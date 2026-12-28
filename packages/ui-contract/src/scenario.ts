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
import type { Json } from "./json.ts";
import { keyOf, kindOf } from "./address.ts";
import { heldFiles } from "./pack-bundle.ts";
import { parseDate, type Calendar } from "./calendar.ts";
import { sourceFromCrews, type RollStay } from "./rollcall.ts";
import type { OrbitPlaced } from "./orbits.ts";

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
}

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
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const words = (x: unknown): x is string => typeof x === "string" && !!x.trim();

/** What is wrong with a scenario record, in words; empty when it is well formed. */
export function checkScenario(x: unknown): string[] {
  if (!isObj(x)) return ["a scenario is an object"];
  const out: string[] = [];
  if (x.schema !== SCENARIO_SCHEMA) out.push(`schema is ${SCENARIO_SCHEMA}`);
  for (const k of ["id", "name", "answer", "about", "from", "to"]) if (!words(x[k])) out.push(`${k} is missing`);
  if (words(x.answer) && !x.answer.includes("{launches}")) out.push("answer says {launches}, which the count fills in");
  const steps = (k: string, list: unknown) => {
    if (!Array.isArray(list)) return void out.push(`${k} is a list`);
    list.forEach((s, i) => {
      for (const f of ["id", "name", "about"]) if (!isObj(s) || !words(s[f])) out.push(`${k} ${i + 1}: ${f} is missing`);
    });
  };
  steps("steps", x.steps);
  if (Array.isArray(x.steps) && !x.steps.length) out.push("a scenario has at least one step");
  if (x.home !== undefined) steps("home", x.home);
  if (x.base !== undefined && !words(x.base)) out.push("base is a construct's id");
  return out;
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

/** A scenario's totals, counted from the pack's flights. */
export function countScenario(books: FlightBooks, sc: Scenario): ScenarioCount {
  const steps = sc.steps.map((s) => countStep(books, s.id));
  const home = (sc.home ?? []).map((s) => countStep(books, s.id));
  const sum = (k: (typeof TONNES)[number] | "launches" | "tankers" | "stores" | "ships") => steps.reduce((a, s) => a + s[k], 0);
  const crossings = steps.flatMap((s) => s.crossings);
  const people = [...new Set(steps.flatMap((s) => s.people))];
  const least = (xs: number[]) => (xs.length ? Math.min(...xs) : null);
  const most = (xs: number[]) => (xs.length ? Math.max(...xs) : null);
  const mine = new Set(people);
  const stays = books.stays.filter((p) => p.on === sc.base && mine.has(p.person));
  const times = [...new Set(stays.flatMap((p) => (p.to_s === null ? [p.from_s] : [p.from_s, p.to_s])))].sort((a, b) => a - b);
  return {
    steps, home,
    all: {
      id: sc.id, launches: sum("launches"), tankers: sum("tankers"), stores: sum("stores"), ships: sum("ships"), crossings, people,
      first_launch_s: least(steps.flatMap((s) => s.first_launch_s ?? [])), last_launch_s: most(steps.flatMap((s) => s.last_launch_s ?? [])),
      poured_t: sum("poured_t"), taken_up_t: sum("taken_up_t"), boiled_t: sum("boiled_t"), landed_t: sum("landed_t"), made_t: sum("made_t"),
    },
    first_landing_s: least(crossings.map((c) => c.arrive_s)),
    first_people_s: least(crossings.filter((c) => c.people.length).map((c) => c.arrive_s)),
    at_base: times.map((t) => ({ from_s: t, people: new Set(stays.filter((p) => p.from_s <= t && (p.to_s === null || p.to_s > t)).map((p) => p.person)).size })),
    marks: [...new Set([...crossings, ...home.flatMap((s) => s.crossings)].map((c) => c.mark))].sort(),
  };
}

export interface PackScenarios {
  /** The pack's id and name. */
  pack: string;
  label: string;
  books: FlightBooks;
  scenarios: Scenario[];
}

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
    const good = list.filter((s) => {
      const wrong = checkScenario(s);
      if (wrong.length) problems.push(`${label}: ${wrong.join("; ")}`);
      return !wrong.length;
    }) as Scenario[];
    const books = flightBooks(p);
    if ("why" in books) problems.push(`${label}: ${books.why}`);
    else if (good.length) found.push({ pack: id, label, books, scenarios: good });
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
