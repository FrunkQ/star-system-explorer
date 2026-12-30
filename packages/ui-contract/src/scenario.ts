// Mission scenarios (track MS, handover/design/SSE4-mission-scenarios-design.md; Alex, 28 Dec 2026: "how many rocket
// flights to get a manned colony on Mars - all the fuel runs, robots assembling base first before humans... one of a
// bunch of scenarios"). A pack carries a scenario as a short record (`provides.other.scenarios`, `sse.scenario/1`): its
// steps, in words, each with the id its flights carry. Every number is counted here from those flights: the pack's
// launch rows, its flight logs and its crews. A record never types a total, and this file works no physics out.
//
// What is counted, and why so (design section 4):
// - launches are the pack's launch rows, one each. A log's `launch` events are not summed: a ship and its booster both
//   log one, and so does a ship leaving Mars;
// - every transfer is logged on both sides, so one side is read: fuel poured is the ship's `refuel` from a store, fuel
//   taken up is the store's `load`, cargo landed is the ship's `unload` after it arrives.
import { constant } from "./sheet.ts";
import type { Json } from "./json.ts";
import { keyOf, kindOf } from "./address.ts";
import { heldFiles } from "./pack-bundle.ts";
import { dateOf, GREGORIAN, parseDate, type Calendar } from "./calendar.ts";
import { roundTo, sayNumber } from "./figures.ts";
import { sourceFromCrews, type RollStay } from "./rollcall.ts";
import type { OrbitPlaced } from "./orbits.ts";
import type { ViewSession } from "./session.ts";

export const SCENARIO_SCHEMA = "sse.scenario/1";
/** What a launch row's `purpose` says of the two kinds of flight that do not go anywhere else. */
export const TANKER = "tanker";
export const STORE = "store";

export interface ScenarioStep {
  /** The step its flights carry: a launch row's `step`, a stop's `journey_id`. */
  id: string;
  name: string;
  /** What happens, in a sentence or two. */
  about: string;
  /** The step as figures the kernel works out again when one is changed (`fleet_plan`, MS2). */
  plan?: StepPlan;
}

/** Ships alike in a step: words, when they land, and what the kernel reads (`sse_nav::fleet::Fleet`). */
export interface PlannedFleet {
  /** Its own name inside its step, which a trip home finds it by however the list is put in order. */
  id?: string;
  name: string;
  /** People aboard each. */
  people: number;
  /** When the first lands, and how long after it each other one does, in days from the step's first. */
  lands_day: number;
  lands_every_days: number;
  /** It goes only as far as orbit round the other world: launched, but no landing of its own. */
  stays_up?: boolean;
  /** The design it is drawn as (`design:<id>`). */
  craft?: string;
  ship: { count: number; dry_t: number; load_t: number; exhaust_km_s: number; push_km_s: number; fix_km_s?: number; tank_t: number; landing?: { push_km_s?: number; fuel_t?: number; load_t?: number; spare?: number }; kept_t?: number; climb?: { push_km_s: number; load_t: number }; tows_t?: number; leaves_day?: number; every_days?: number };
}

/** The tanks in orbit and their tankers (`sse_nav::fleet::Stores`). */
export interface PlannedStores {
  count: number;
  holds_t: number;
  tanker_load_t: number;
  boils_pct_day: number;
  from_day: number;
  to_day: number;
  after_launch_days?: number;
  fill_days_before: number;
  first_fill_days_before: number;
}

export interface StepPlan {
  /** The step's first day (its first store's launch), in the pack's seconds; every other time counts from it. */
  starts_s: number;
  /** How long before it leaves for the other world a ship is launched. */
  up_days_before: number;
  fleets: PlannedFleet[];
  stores?: PlannedStores;
  /** Where its ships go, so the plan can be flown on the map (MS4). */
  flying?: StepFlying;
}

/** An orbit's shape and tilt, as a flight log's `elements` has them, without the time. */
export interface PlannedOrbit {
  a_m: number;
  e: number;
  i_deg: number;
  node_deg: number;
  peri_deg: number;
  m0_deg: number;
}

/** Where a step's ships start, wait and land. */
export interface StepFlying {
  vehicle?: string;
  /** The orbit they are launched to and leave from, round the world they start at. */
  orbit: PlannedOrbit;
  pads: { name: string; lat_deg: number; lon_deg: number }[];
  /** Landing places, in rows of seven from the `first` one. */
  lands: { lat_deg: number; lon_deg: number; row_deg: number; along_deg: number; first: number };
  /** The designs a tanker and a store are drawn as. */
  tanker?: string;
  store?: string;
  /** The orbit they stop in at the far world for a day first, where no air slows them. */
  circles?: PlannedOrbit;
  /** How long a ship that climbs again stays down. */
  stays_days?: number;
  /** It ends in the `circles` orbit and never lands. */
  ends_up?: boolean;
  /** A trip home: the step and fleet its ships went out in, the fleet by its id or its place in the list. */
  came?: { step: string; fleet: number | string };
}

/** A figure a person may change: words, limits, and which numbers of the steps it moves. */
export interface ScenarioFigure {
  id: string;
  name: string;
  unit: string;
  /** The least and the most it can be set to, and how far one nudge moves it. */
  least: number;
  most: number;
  by: number;
  /** Where the pack's own value comes from: a key of `MARK_WORDS`. */
  mark: string;
  why: string;
  /** Paths from a step's id (`machines-2028.fleets.0.ship.load_t`). The figure is the first one's value; the others
   * keep their ratio to it. */
  moves: string[];
}

/** Where a number comes from, in words: a log's marks, and what the app works out itself. */
export const MARK_WORDS: Readonly<Record<string, string>> = { recorded: "flown", planned: "announced", estimated: "our guess", worked: "worked out", yours: "yours" };

export interface Scenario {
  schema: typeof SCENARIO_SCHEMA;
  id: string;
  name: string;
  /** The answer as a sentence: `{launches}` and `{people}` are filled in from the count. */
  answer: string;
  about: string;
  /** The worlds it goes between, by address. */
  from: string;
  to: string;
  steps: ScenarioStep[];
  /** The trips home, drawn and told but not counted in the launches. */
  home?: ScenarioStep[];
  /** The base it builds, by construct id: who is there, and what is made there. */
  base?: string;
  /** What a person may change (MS2); each step a figure moves has a `plan`. */
  figures?: ScenarioFigure[];
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const words = (x: unknown): x is string => typeof x === "string" && !!x.trim();

/** What is wrong with a scenario record, in words; empty when it is well formed. */
export function checkScenario(x: unknown): string[] {
  if (!isObj(x)) return ["a scenario is an object"];
  const out: string[] = [];
  if (x.schema !== SCENARIO_SCHEMA) out.push(`schema is ${SCENARIO_SCHEMA}`);
  for (const k of ["id", "name", "answer", "from", "to"]) if (!words(x[k])) out.push(`${k} is missing`);
  if (typeof x.about !== "string") out.push("about is missing");
  if (words(x.answer) && !x.answer.includes("{launches}")) out.push("answer says {launches}, which the count fills in");
  const steps = (k: string, list: unknown) => {
    if (!Array.isArray(list)) return void out.push(`${k} is a list`);
    list.forEach((s, i) => {
      for (const f of ["id", "name"]) if (!isObj(s) || !words(s[f])) out.push(`${k} ${i + 1}: ${f} is missing`);
      // A sentence about it may be empty: a plan made by hand need not say more than its name.
      if (isObj(s) && typeof s.about !== "string") out.push(`${k} ${i + 1}: about is missing`);
    });
  };
  steps("steps", x.steps);
  if (Array.isArray(x.steps) && !x.steps.length) out.push("a scenario has at least one step");
  if (x.home !== undefined) steps("home", x.home);
  if (x.base !== undefined && !words(x.base)) out.push("base is a construct's id");
  if (x.figures !== undefined && !Array.isArray(x.figures)) out.push("figures is a list");
  else if (!out.length)
    (x.figures as unknown[] | undefined)?.forEach((f, i) => {
      if (!isObj(f) || !["id", "name", "mark", "why"].every((k) => words(f[k])) || typeof f.unit !== "string") return void out.push(`figure ${i + 1}: id, name, unit, mark and why are words`);
      if (!(typeof f.mark === "string" && f.mark in MARK_WORDS)) out.push(`figure ${f.id}: mark is one of ${Object.keys(MARK_WORDS).join(", ")}`);
      if (![f.least, f.most, f.by].every((v) => typeof v === "number" && Number.isFinite(v)) || (f.least as number) >= (f.most as number) || (f.by as number) <= 0) out.push(`figure ${f.id}: least, most and by are numbers, least first`);
      if (!Array.isArray(f.moves) || !f.moves.length) return void out.push(`figure ${f.id}: moves names at least one number`);
      for (const m of f.moves) if (!(Number(numberAt(x as unknown as Scenario, String(m))?.get()) > 0)) out.push(`figure ${f.id}: ${String(m)} is no number above zero in a step's plan`);
    });
  return out;
}

/** The number a figure's path names, to read or to write; undefined when there is none there. */
function numberAt(sc: Scenario, path: string): { get(): unknown; set(v: number): void } | undefined {
  const [id, ...keys] = path.split(".");
  let at: unknown = [...sc.steps, ...(sc.home ?? [])].find((s) => s.id === id)?.plan;
  const last = keys.pop();
  for (const k of keys) at = at && typeof at === "object" && Object.hasOwn(at, k) ? (at as Record<string, unknown>)[k] : undefined;
  if (!last || !at || typeof at !== "object" || !Object.hasOwn(at, last)) return undefined;
  const o = at as Record<string, unknown>;
  return { get: () => o[last], set: (v) => void (o[last] = v) };
}

/** The fleet a trip home's ships went out in: its place in its step's list, or -1. */
export function cameFrom(sc: Pick<Scenario, "steps">, came: NonNullable<StepFlying["came"]>): number {
  if (typeof came.fleet === "number") return came.fleet;
  return sc.steps.find((s) => s.id === came.step)?.plan?.fleets.findIndex((f) => f.id === came.fleet) ?? -1;
}

const everyStep = (sc: Scenario): ScenarioStep[] => [...sc.steps, ...(sc.home ?? [])];

/** The sliders of a plan that brings none (one made by hand): its own numbers, each once. A number every step shares,
 * such as what a tanker carries, is one slider. Made as the plan is read, so they are never behind it. */
export function planFigures(sc: Scenario): ScenarioFigure[] {
  const at = new Map<string, { name: string; unit: string; by?: number; v: number; moves: string[] }>();
  const put = (id: string, name: string, unit: string, v: number | undefined, move: string, by?: number) => {
    if (!(v! > 0)) return;
    const f = at.get(id) ?? { name, unit, v: v!, moves: [], ...(by ? { by } : {}) };
    f.moves.push(move);
    at.set(id, f);
  };
  const crafts = new Set(everyStep(sc).flatMap((s) => (s.plan?.fleets ?? []).filter((f) => !f.stays_up).map((f) => f.craft ?? f.name)));
  for (const s of everyStep(sc)) {
    const p = s.plan;
    if (!p) continue;
    if (p.stores) {
      put("tanker", "Fuel one tanker brings", "t", p.stores.tanker_load_t, `${s.id}.stores.tanker_load_t`);
      put("boil", "Boiled away in a day", "%", p.stores.boils_pct_day, `${s.id}.stores.boils_pct_day`, 0.01);
      put(`${s.id}-stores`, "Fuel stores, at least", "", p.stores.count, `${s.id}.stores.count`, 1);
    }
    p.fleets.forEach((f, k) => {
      if (f.stays_up) return;
      const [on, own] = [`${s.id}.fleets.${k}`, `${s.id}-${f.id ?? k + 1}`];
      const kind = f.craft ?? f.name;
      const which = crafts.size > 1 ? `, ${f.name}` : "";
      put(`empty-${kind}`, `A ship's empty weight${which}`, "t", f.ship.dry_t, `${on}.ship.dry_t`);
      put(`exhaust-${kind}`, `Speed of the engines' exhaust${which}`, "km/s", f.ship.exhaust_km_s, `${on}.ship.exhaust_km_s`, 0.01);
      put(`${own}-count`, `${f.name}: how many`, "", f.ship.count, `${on}.ship.count`, 1);
      put(`${own}-people`, `${f.name}: people on each`, "", f.people, `${on}.people`, 1);
      put(`${own}-cargo`, `${f.name}: cargo on each`, "t", f.ship.load_t, `${on}.ship.load_t`);
      put(`${own}-push`, `${f.name}: push to leave`, "km/s", f.ship.push_km_s, `${on}.ship.push_km_s`, 0.01);
    });
  }
  return [...at].map(([id, f]) => {
    const by = f.by ?? roundTo(f.v / 50, 1);
    return { id, name: f.name, unit: f.unit, least: by, most: roundTo(by * Math.ceil(Math.max(3 * f.v, 10 * by) / by), 6), by, mark: "yours", why: "", moves: f.moves };
  });
}

/** What a figure is in the pack's own plan. */
export const packFigure = (sc: Scenario, f: ScenarioFigure): number => Number(numberAt(sc, f.moves[0]!)?.get());

/** A value a figure may take: inside its limits, on one of its steps. */
export function fitFigure(f: ScenarioFigure, v: number): number {
  const on = f.least + Math.round((Math.min(f.most, Math.max(f.least, v)) - f.least) / f.by) * f.by;
  return Math.round(Math.min(f.most, on) * 1e6) / 1e6;
}

/** The plan with some figures changed; the pack's own is not touched. */
export function changedScenario(sc: Scenario, changes: Readonly<Record<string, number>>): Scenario {
  const out = structuredClone(sc);
  for (const f of sc.figures ?? []) {
    const v = changes[f.id];
    if (v === undefined) continue;
    const by = v / packFigure(sc, f);
    f.moves.forEach((m, i) => {
      const was = Number(numberAt(sc, m)?.get());
      const now = i === 0 ? v : was * by;
      numberAt(out, m)?.set(m.endsWith(".count") || m.endsWith(".people") ? Math.round(now) : now);
    });
  }
  return out;
}

/** What the kernel answers for one step (`fleet_plan`). */
export interface FleetPlan {
  ships: { need_t: number; push_t: number; fix_t: number; landing_t: number; climb_t: number; too_much: boolean }[];
  poured_t: number;
  landed_t: number;
  ship_launches: number;
  tankers: number;
  stores: number;
  taken_up_t: number;
  boiled_t: number;
  fullest_t: number;
  why?: string;
  /** Every tanker flight, every ship's filling, and what each store lost, when asked for. */
  days?: { tankers: { day: number; store: number }[]; filled: { fleet: number; ship: number; store: number; day: number }[]; boiled_t: number[] };
}

/** What to ask of a step: its ships and its stores, without the words. */
export const fleetAsk = (p: StepPlan, days = false) => ({ fleets: p.fleets.map((f) => f.ship), ...(p.stores ? { stores: p.stores } : {}), ...(days ? { days } : {}) });

const PLAN_DAY_S = constant("day");

/** A step's flights as worked out, in the shape the count from the logs has. */
export function plannedStep(step: ScenarioStep, a: FleetPlan, home = false): StepCount {
  const p = step.plan!;
  const day = (d: number) => p.starts_s + d * PLAN_DAY_S;
  const crossings = p.fleets.flatMap((f, k) =>
    Array.from({ length: f.stays_up ? 0 : f.ship.count }, (_, i) => ({
      construct: `${step.id}-${k + 1}-${i + 1}`, name: f.name,
      leave_s: day((f.ship.leaves_day ?? 0) + i * (f.ship.every_days ?? 1)), arrive_s: day(f.lands_day + i * f.lands_every_days),
      people: Array.from({ length: f.people }, (_, j) => `${step.id}-${k + 1}-${i + 1}-${j + 1}`), mark: "worked",
    })),
  ).sort((x, y) => x.leave_s - y.leave_s || x.arrive_s - y.arrive_s);
  const up = home || !crossings.length ? null : crossings[crossings.length - 1]!.leave_s - p.up_days_before * PLAN_DAY_S;
  return {
    id: step.id, launches: home ? 0 : a.ship_launches + a.tankers + a.stores, tankers: a.tankers, stores: a.stores, ships: home ? 0 : a.ship_launches,
    first_launch_s: up === null ? null : p.stores ? p.starts_s : crossings[0]!.leave_s - p.up_days_before * PLAN_DAY_S, last_launch_s: up,
    crossings, people: crossings.flatMap((c) => c.people),
    poured_t: home ? 0 : a.poured_t, taken_up_t: a.taken_up_t, boiled_t: a.boiled_t, landed_t: home ? 0 : a.landed_t, made_t: home ? a.poured_t : 0,
  };
}

/** Whether every step can be worked out, so its figures can be changed. */
export const canChange = (sc: Scenario): boolean => !!sc.figures?.length && [...sc.steps, ...(sc.home ?? [])].every((s) => s.plan);

/** A changed scenario's totals, from the kernel's answer for each step (steps first, then the ways home). */
export function countPlanned(sc: Scenario, answers: readonly FleetPlan[]): ScenarioCount {
  const steps = sc.steps.map((s, i) => plannedStep(s, answers[i]!));
  const home = (sc.home ?? []).map((s, i) => plannedStep(s, answers[sc.steps.length + i]!, true));
  // Who is at the base: everyone who has landed less everyone who has left, and never fewer than nobody.
  const moves = [...steps.flatMap((s) => s.crossings.map((c) => ({ t: c.arrive_s, n: c.people.length }))), ...home.flatMap((s) => s.crossings.map((c) => ({ t: c.leave_s, n: -c.people.length })))].filter((m) => m.n).sort((a, b) => a.t - b.t);
  let there = 0;
  const at_base = moves.map((m) => ({ from_s: m.t, people: (there = Math.max(0, there + m.n)) }));
  return total(sc, steps, home, at_base);
}

/** What does not hold together in a worked-out plan, in words. It warns and never refuses. */
export function planWarnings(sc: Scenario, answers: readonly FleetPlan[], say: (tonnes: number) => string): string[] {
  return [...sc.steps, ...(sc.home ?? [])].flatMap((s, i) => {
    const a = answers[i]!;
    const out = a.why ? [`${s.name}: ${a.why}`] : [];
    s.plan!.fleets.forEach((f, k) => {
      const n = a.ships[k]!;
      if (f.ship.count && n.too_much) out.push(`${s.name}: ${f.name.toLowerCase()} need ${say(n.need_t)} each, and their tanks hold ${say(f.ship.tank_t)}.`);
      const flown = f.ship.landing?.load_t;
      if (flown !== undefined && f.ship.load_t > flown) out.push(`${s.name}: a landing with ${say(f.ship.load_t)} aboard has not been flown here. Its fuel is the ${say(flown)} landing's, scaled up by weight, and the engines may be too weak for it.`);
    });
    return out;
  });
}

interface Stop {
  at_s: number;
  kind: string;
  mark?: string;
  type?: string;
  journey_id?: string;
  tonnes?: number;
  fuel_kg?: number;
  resource_key?: string;
  from_construct_id?: string;
}

export interface LaunchRow {
  at_s: number;
  purpose: string;
  step: string;
  construct: string;
}

/** A pack's flights, as the count reads them. */
export interface FlightBooks {
  launches: LaunchRow[];
  logs: { construct: string; name: string; stops: Stop[] }[];
  stays: RollStay[];
  calendar: Calendar;
}

/** A day written "2028 Aug 20", as the catalogues write it, in the calendar's seconds. */
function rowDay(cal: Calendar, text: unknown): number | undefined {
  const m = /^(-?\d+) (\p{L}+) +(\d+)/u.exec(String(text));
  const month = m && cal.months?.find((x) => x.name.toLowerCase().startsWith(m[2]!.toLowerCase()));
  return m && month ? parseDate({ ...cal, format: "{mday} {month} {year}" }, `${m[3]} ${month.name} ${m[1]}`) : undefined;
}

/** The flights a pack holds: its launch rows, logs and crews. Null with the reason when one of them is missing. */
export function flightBooks(pack: unknown): FlightBooks | { why: string } {
  const held = heldFiles(pack);
  const other = (pack as { provides?: { other?: { files?: { catalogue?: unknown }; crews?: unknown; calendar?: Calendar } } } | null)?.provides?.other;
  if (!held || !other) return { why: "This pack holds no flights to count." };
  if (!other.calendar) return { why: "This pack gives no calendar, so its launch days cannot be read." };
  const read = (f: unknown) => (typeof f === "string" ? (held(f) as Record<string, Json> | null) : null);
  const cat = read(other.files?.catalogue);
  const index = read("logs/index.json");
  const columns = cat?.launch_columns;
  if (!Array.isArray(columns) || !Array.isArray(cat?.launches) || !Array.isArray(index?.logs)) return { why: "This pack holds no launch rows and flight logs to count." };
  const col = (n: string) => columns.indexOf(n);
  const [day, purpose, step, construct] = [col("date_utc"), col("purpose"), col("step"), col("construct")];
  if ([day, purpose, step, construct].some((i) => i < 0)) return { why: "This pack's launch rows do not say what each launch is for." };
  const cal = other.calendar;
  const launches = (cat.launches as Json[][]).flatMap((r) => {
    const at_s = rowDay(cal, r[day]);
    return at_s !== undefined && typeof r[step] === "string" ? [{ at_s, purpose: String(r[purpose]), step: r[step] as string, construct: String(r[construct]) }] : [];
  });
  const logs = (index.logs as { path?: unknown }[]).flatMap((row) => {
    const l = read(`logs/${String(row.path)}`);
    const events = Array.isArray(l?.events) ? (l.events as unknown as Stop[]) : [];
    return l ? [{ construct: String(l.construct), name: String(l.name ?? l.construct), stops: events.filter((e) => e.kind === "stop") }] : [];
  });
  const crews = read(other.crews);
  return { launches, logs, stays: crews ? sourceFromCrews(crews, []).stays : [], calendar: cal };
}

/** One ship's crossing in a step. */
export interface Crossing {
  construct: string;
  name: string;
  leave_s: number;
  arrive_s: number;
  /** Who was aboard as it left. */
  people: string[];
  mark: string;
}

export interface StepCount {
  id: string;
  launches: number;
  tankers: number;
  stores: number;
  /** Launches that go on somewhere: neither a tanker nor a store. */
  ships: number;
  /** The first and last launch day; null for a step with no launch from the ground. */
  first_launch_s: number | null;
  last_launch_s: number | null;
  crossings: Crossing[];
  people: string[];
  /** Tonnes: poured into ships in orbit, carried up to the stores, boiled away there, landed, made at the base. */
  poured_t: number;
  taken_up_t: number;
  boiled_t: number;
  landed_t: number;
  made_t: number;
}

/** Everything one step's flights did. */
export function countStep(books: FlightBooks, id: string): StepCount {
  const rows = books.launches.filter((l) => l.step === id);
  const stores = new Set(books.launches.filter((l) => l.purpose === STORE).map((l) => l.construct));
  const launched = new Set(books.launches.map((l) => l.construct));
  const n = (p: string) => rows.filter((l) => l.purpose === p).length;
  const c: StepCount = {
    id, launches: rows.length, tankers: n(TANKER), stores: n(STORE), ships: rows.length - n(TANKER) - n(STORE),
    first_launch_s: rows.length ? Math.min(...rows.map((l) => l.at_s)) : null,
    last_launch_s: rows.length ? Math.max(...rows.map((l) => l.at_s)) : null,
    crossings: [], people: [], poured_t: 0, taken_up_t: 0, boiled_t: 0, landed_t: 0, made_t: 0,
  };
  for (const log of books.logs) {
    let left: Stop | null = null;
    const arrived = () => c.crossings.some((x) => x.construct === log.construct);
    for (const s of log.stops) {
      if (s.journey_id !== id) continue;
      const store = stores.has(log.construct);
      if (s.type === "depart") left = s;
      else if (s.type === "arrive" && left) {
        const from = left.at_s;
        const people = books.stays.filter((p) => p.on === log.construct && p.from_s <= from && (p.to_s === null || p.to_s > from)).map((p) => p.person);
        c.crossings.push({ construct: log.construct, name: log.name, leave_s: from, arrive_s: s.at_s, people: [...new Set(people)], mark: left.mark ?? "estimated" });
        left = null;
      } else if (s.type === "refuel" && s.from_construct_id && stores.has(s.from_construct_id)) c.poured_t += (s.fuel_kg ?? 0) / 1000;
      // Made there: what a ship takes on from something that never flew up on a launch of its own.
      else if (s.type === "refuel" && s.from_construct_id && !launched.has(s.from_construct_id)) c.made_t += (s.fuel_kg ?? 0) / 1000;
      else if (s.type === "load" && store) c.taken_up_t += s.tonnes ?? 0;
      else if (s.type === "vent") c.boiled_t += s.tonnes ?? 0;
      else if (s.type === "unload" && s.resource_key === "cargo" && arrived()) c.landed_t += s.tonnes ?? 0;
    }
  }
  c.crossings.sort((a, b) => a.leave_s - b.leave_s || a.arrive_s - b.arrive_s);
  c.people = [...new Set(c.crossings.flatMap((x) => x.people))];
  return c;
}

export interface ScenarioCount {
  steps: StepCount[];
  home: StepCount[];
  /** The steps added up; its crossings and people are all of theirs. */
  all: StepCount;
  first_landing_s: number | null;
  first_people_s: number | null;
  /** How many of its people are at the base, from each time on. */
  at_base: { from_s: number; people: number }[];
  /** Every mark its crossings carry: recorded, planned, estimated. */
  marks: string[];
}

const TONNES = ["poured_t", "taken_up_t", "boiled_t", "landed_t", "made_t"] as const;

/** The steps added up. */
function total(sc: Scenario, steps: StepCount[], home: StepCount[], at_base: ScenarioCount["at_base"]): ScenarioCount {
  const sum = (k: (typeof TONNES)[number] | "launches" | "tankers" | "stores" | "ships") => steps.reduce((a, s) => a + s[k], 0);
  const crossings = steps.flatMap((s) => s.crossings);
  const least = (xs: number[]) => (xs.length ? Math.min(...xs) : null);
  const most = (xs: number[]) => (xs.length ? Math.max(...xs) : null);
  return {
    steps, home,
    all: {
      id: sc.id, launches: sum("launches"), tankers: sum("tankers"), stores: sum("stores"), ships: sum("ships"), crossings, people: [...new Set(steps.flatMap((s) => s.people))],
      first_launch_s: least(steps.flatMap((s) => s.first_launch_s ?? [])), last_launch_s: most(steps.flatMap((s) => s.last_launch_s ?? [])),
      poured_t: sum("poured_t"), taken_up_t: sum("taken_up_t"), boiled_t: sum("boiled_t"), landed_t: sum("landed_t"), made_t: sum("made_t"),
    },
    first_landing_s: least(crossings.map((c) => c.arrive_s)),
    first_people_s: least(crossings.filter((c) => c.people.length).map((c) => c.arrive_s)),
    at_base,
    marks: [...new Set([...crossings, ...home.flatMap((s) => s.crossings)].map((c) => c.mark))].sort(),
  };
}

/** A scenario's totals, counted from the pack's flights. */
export function countScenario(books: FlightBooks, sc: Scenario): ScenarioCount {
  const steps = sc.steps.map((s) => countStep(books, s.id));
  const home = (sc.home ?? []).map((s) => countStep(books, s.id));
  const mine = new Set(steps.flatMap((s) => s.people));
  const stays = books.stays.filter((p) => p.on === sc.base && mine.has(p.person));
  const times = [...new Set(stays.flatMap((p) => (p.to_s === null ? [p.from_s] : [p.from_s, p.to_s])))].sort((a, b) => a - b);
  return total(sc, steps, home, times.map((t) => ({ from_s: t, people: new Set(stays.filter((p) => p.from_s <= t && (p.to_s === null || p.to_s > t)).map((p) => p.person)).size })));
}

/** Whether the pack holds this scenario's flights; without them it is counted from its figures. */
export const isFlown = (books: FlightBooks, sc: Scenario): boolean => sc.steps.some((s) => books.launches.some((l) => l.step === s.id));

/** The kernel's answer for each step and way home, in order. */
export const askScenario = (session: Pick<ViewSession, "fleetPlan">, sc: Scenario, days = false): Promise<FleetPlan[]> =>
  Promise.all(
    [...sc.steps, ...(sc.home ?? [])].map(async (s) => {
      const r = await session.fleetPlan(fleetAsk(s.plan!, days));
      if (!r.ok) throw new Error(r.message);
      return r.plan;
    }),
  );

/** A scenario's totals: counted from the pack's flights when it holds them, else worked out from its figures. */
export const scenarioCount = async (session: Pick<ViewSession, "fleetPlan">, books: FlightBooks, sc: Scenario): Promise<ScenarioCount> => (isFlown(books, sc) ? countScenario(books, sc) : countPlanned(sc, await askScenario(session, sc)));

/** A scenario in short: its answer as a sentence and six figures. A pack's page and the Mission scenarios screen both
 * read this, so they cannot disagree. */
export function scenarioSummary(sc: Scenario, c: ScenarioCount, calendar: Calendar, nameOf: (world: string) => string): { answer: string; figures: { k: string; label: string; text: string }[] } {
  const n = (x: number) => sayNumber(Math.round(x), 9);
  const landed = c.first_people_s === null ? null : dateOf(calendar, c.first_people_s);
  const a = c.all;
  return {
    answer: sc.answer.replace("{launches}", n(a.launches)).replace("{people}", n(a.people.length)),
    figures: [
      { k: "ships", label: `Ships that go to ${nameOf(sc.to)}`, text: n(a.ships) },
      { k: "tankers", label: "Tanker flights", text: n(a.tankers) },
      { k: "stores", label: "Fuel stores in orbit", text: n(a.stores) },
      { k: "poured", label: "Fuel poured in orbit", text: `${n(a.poured_t)} t` },
      { k: "landed", label: "Cargo landed", text: `${n(a.landed_t)} t` },
      { k: "people", label: "First people land", text: landed ? `${landed.month ?? ""} ${landed.year}`.trim() : "nobody goes" },
    ],
  };
}

export interface PackScenarios {
  /** The pack's id and name. */
  pack: string;
  label: string;
  books: FlightBooks;
  scenarios: Scenario[];
}

/** The days of a plan that brings no calendar of its own (one made by hand): the everyday one, from J2000. */
export const PLAN_CALENDAR: Calendar = { ...GREGORIAN, epoch_s: -PLAN_DAY_S / 2 };
/** The books of a pack that holds plans and no flights. */
export const NO_FLIGHTS: FlightBooks = { launches: [], logs: [], stays: [], calendar: PLAN_CALENDAR };

/** The scenarios in the stack's packs, top first, with each pack's flights read once. Malformed ones are left out. */
export function packScenarios(packs: readonly unknown[]): { found: PackScenarios[]; problems: string[] } {
  const found: PackScenarios[] = [];
  const problems: string[] = [];
  for (const p of [...packs].reverse()) {
    const doc = p as { id?: unknown; provides?: { other?: { scenarios?: unknown; about?: { label?: unknown } } } } | null;
    const list = doc?.provides?.other?.scenarios;
    if (!Array.isArray(list) || !list.length) continue;
    const id = String(doc!.id ?? "");
    const label = words(doc!.provides!.other!.about?.label) ? (doc!.provides!.other!.about!.label as string) : id;
    const good = (list.filter((s) => {
      const wrong = checkScenario(s);
      if (wrong.length) problems.push(`${label}: ${wrong.join("; ")}`);
      return !wrong.length;
    }) as Scenario[]).map((s) => (s.figures?.length || ![...s.steps, ...(s.home ?? [])].every((x) => x.plan) ? s : { ...s, figures: planFigures(s) }));
    // A pack that holds no flights at all is no fault where its plans can be worked out from their own figures.
    const books = !heldFiles(p) && good.some(canChange) ? NO_FLIGHTS : flightBooks(p);
    if ("why" in books) problems.push(`${label}: ${books.why}`);
    else {
      // One with neither flights nor figures has nothing to count.
      const told = good.filter((sc) => isFlown(books, sc) || canChange(sc) || (problems.push(`${label}: ${sc.name} has no flights in the pack and no figures to work them out from`), false));
      if (told.length) found.push({ pack: id, label, books, scenarios: told });
    }
  }
  return { found, problems };
}

/** A world the pack names, as the open system holds it: the campaign keeps the Solar System under an address of its own. */
export const worldHere = (addresses: readonly string[], world: string): string | undefined => addresses.find((a) => a === world) ?? addresses.find((a) => kindOf(a) === kindOf(world) && keyOf(a) === keyOf(world));

/** How far apart two bodies of a system are at each time the kernel placed them, metres. */
export function apart(bodies: readonly OrbitPlaced[], a: string, b: string): (number | null)[] {
  const at = (x: string) => bodies.find((o) => o.address === x)?.at ?? [];
  const other = at(b);
  return at(a).map((p, i) => {
    const q = other[i]?.sys_m;
    return p.sys_m && q ? Math.hypot(p.sys_m[0] - q[0], p.sys_m[1] - q[1], p.sys_m[2] - q[2]) : null;
  });
}
