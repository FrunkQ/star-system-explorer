// A mission plan made by hand (track MS, package MS5): the kinds table's row for `sse.scenario/1`. Its parts are its
// steps and its trips home; inside each, the ships that go together. The shared editor (making.ts, track MK) does the
// rest, and every total, date and launch on the screen is worked out from the plan as it is changed.
//
// While it is a draft a plan is one list: a trip home is a step whose `kind` is "home". `kept` puts the two lists of
// the record back. Dates are typed as days; the plan keeps them as days from its step's first one, so moving a step's
// first day moves everything in it.
import { formatDate, parseDate } from "./calendar.ts";
import type { Json } from "./json.ts";
import { getAt, setAt, type Choice, type Doc, type Fault, type FieldRow, type MadePart, type MakeKind } from "./making.ts";
import type { PackDoc } from "./physics.ts";
import { checkScenario, PLAN_CALENDAR, SCENARIO_SCHEMA, worldHere, type PlannedFleet, type PlannedOrbit, type Scenario, type ScenarioStep, type StepFlying, type StepPlan } from "./scenario.ts";
import { constant } from "./sheet.ts";
import { packShipDesigns } from "./ship-design.ts";

/** A world a plan may go between, as the open system has it. */
export interface PlanWorld extends Choice {
  radius_m?: number;
  moon?: boolean;
}
/** What the app has open that a pack does not say: its worlds, its ship designs, and the second in view. */
export interface PlanHere {
  worlds: readonly PlanWorld[];
  ships: readonly Choice[];
  at_s: number;
}
interface PlanHolds {
  worlds: readonly PlanWorld[];
  ships: readonly Choice[];
}
export type DraftStep = ScenarioStep & { kind: "step" | "home" };

const DAY = constant("day");
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const say = (v: unknown): string => (typeof v === "string" ? v : "");
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

// --- Days ----------------------------------------------------------------------------------------------------------

/** The plan's calendar, written year-month-day as a date field keeps it. */
const YMD = { ...PLAN_CALENDAR, months: PLAN_CALENDAR.months!.map((m, i) => ({ ...m, name: String(i + 1).padStart(2, "0") })), format: "{year:04}-{month}-{mday:02}" };
const ymd = (s: number) => formatDate(YMD, s);
/** The second a typed day is, at the same time of day as before. */
function onDay(value: Json | undefined, was: number): number {
  const to = parseDate(YMD, say(value));
  const from = parseDate(YMD, ymd(was));
  return to === undefined || from === undefined ? was : was + (to - from);
}
const planOf = (step: unknown): StepPlan | undefined => (isObj(step) && isObj(step.plan) ? (step.plan as unknown as StepPlan) : undefined);
const stepsOf = (doc: Doc): DraftStep[] => (Array.isArray(doc.steps) ? (doc.steps as unknown as DraftStep[]) : []);
const firstLeaves = (p: StepPlan): number => Math.min(...p.fleets.map((f) => num(f.ship.leaves_day)));

// --- The starting values of a new one: our guesses, each there to be changed -----------------------------------------

const newFleet = (): PlannedFleet => ({ name: "Ships", people: 0, lands_day: 300, lands_every_days: 1, ship: { count: 1, dry_t: 120, load_t: 50, exhaust_km_s: 3.6, push_km_s: 3.6, fix_km_s: 0.05, tank_t: 1200, landing: { push_km_s: 0.8, spare: 0.1 }, leaves_day: 100, every_days: 1 } });
const newStores = (p: StepPlan, count: number): NonNullable<StepPlan["stores"]> => {
  const to_day = Math.max(11, firstLeaves(p) - p.up_days_before);
  return { count, holds_t: Math.max(100, ...p.fleets.map((f) => f.ship.tank_t)), tanker_load_t: 100, boils_pct_day: 0.1, from_day: 10, to_day, after_launch_days: 0.291667, fill_days_before: 3, first_fill_days_before: 10 };
};
const low = (radius_m: number, up_km: number): PlannedOrbit => ({ a_m: Math.round(radius_m + up_km * 1000), e: 0.0005, i_deg: 0, node_deg: 0, peri_deg: 0, m0_deg: 0 });
const flyingFrom = (from: PlanWorld, to: PlanWorld | undefined): StepFlying => ({
  orbit: low(from.radius_m!, 300),
  pads: [{ name: "Launch pad", lat_deg: 0, lon_deg: 0 }],
  lands: { lat_deg: 0, lon_deg: 0, row_deg: 0.012, along_deg: 0.016, first: 0 },
  ...(to?.moon && to.radius_m ? { circles: low(to.radius_m, 100) } : {}),
});

// --- Fields ----------------------------------------------------------------------------------------------------------

type Row = Omit<Extract<FieldRow, { kind: "figure" }>, "kind">;
/** A plain number of the plan, never less than nothing; cleared, it is the least it can be. */
const figure = (at: string, word: string, more: Partial<Row> = {}): FieldRow =>
  ({ at, word, kind: "figure", least: 0, ...(more.optional ? {} : { write: (p: Json, v: Json | undefined) => setAt(p, at, v ?? Math.max(0, more.least ?? 0)) ?? p }), ...more }) as FieldRow;
const whole = (at: string, word: string, most: number, more: Partial<Row> = {}): FieldRow => figure(at, word, { most, write: (p, v) => setAt(p, at, Math.round(num(v))) ?? p, ...more });
const t = { unit: "t", figure: "mass" } as const;
const speed = { unit: "km/s", figure: "speed" } as const;
const words = (at: string, word: string, most: number, more: Partial<FieldRow> = {}): FieldRow => ({ at, word, kind: "words", most, ...more }) as FieldRow;
const place = (at: string, word: string, most: number): FieldRow => figure(at, word, { least: -most, most, more: true });
const ships = (_d: Doc, holds: unknown) => (holds as PlanHolds).ships;
const design = (at: string, word: string): FieldRow => ({ at, word, kind: "pick", optional: true, more: true, options: ships });

const FLEET: readonly FieldRow[] = [
  words("name", "What they are", 60),
  { at: "craft", word: "Ship design", kind: "pick", optional: true, options: ships },
  whole("ship.count", "How many", 1000),
  whole("people", "People on each", 1000),
  figure("ship.load_t", "Cargo on each", t),
  {
    at: "leaves",
    word: "First leaves",
    kind: "date",
    read: (f, s) => ymd(num(planOf(s)?.starts_s) + num(getAt(f, "ship.leaves_day")) * DAY),
    write: (f, v, s) => {
      const starts = num(planOf(s)?.starts_s);
      return setAt(f, "ship.leaves_day", (onDay(v, starts + num(getAt(f, "ship.leaves_day")) * DAY) - starts) / DAY) ?? f;
    },
  },
  {
    at: "lands",
    word: "First lands",
    kind: "date",
    read: (f, s) => ymd(num(planOf(s)?.starts_s) + num(getAt(f, "lands_day")) * DAY),
    write: (f, v, s) => {
      const starts = num(planOf(s)?.starts_s);
      return { ...(f as Doc), lands_day: (onDay(v, starts + num(getAt(f, "lands_day")) * DAY) - starts) / DAY };
    },
  },
  figure("ship.every_days", "Days between ships", { read: (f) => getAt(f, "ship.every_days") ?? 1, write: (f, v) => ({ ...(setAt(f, "ship.every_days", num(v)) as Doc), lands_every_days: num(v) }) }),
  figure("ship.push_km_s", "Push to leave", speed),
  figure("ship.dry_t", "Empty weight", { ...t, more: true }),
  figure("ship.tank_t", "Its tanks hold", { ...t, more: true }),
  figure("ship.exhaust_km_s", "Speed of the exhaust", { ...speed, least: 0.1, more: true }),
  // A landing is a push, or the fuel one took with a load aboard: the one written last.
  figure("ship.landing.push_km_s", "Push to land", { ...speed, optional: true, more: true, write: (f, v) => landing(f, v === undefined ? undefined : { push_km_s: num(v) }) }),
  figure("ship.landing.fuel_t", "or the fuel to land", { ...t, optional: true, more: true, write: (f, v) => landing(f, v === undefined ? undefined : { fuel_t: num(v), load_t: num(getAt(f, "ship.load_t")) }) }),
  figure("ship.climb.push_km_s", "Push to climb again", { ...speed, optional: true, more: true, write: (f, v) => (v === undefined || !num(v) ? without(f, "climb") : (setAt(f, "ship.climb", { load_t: num(getAt(f, "ship.climb.load_t")), push_km_s: num(v) }) ?? f)) }),
  figure("ship.kept_t", "Fuel kept over", { ...t, optional: true, more: true }),
  figure("ship.tows_t", "It tows", { ...t, optional: true, more: true }),
  { at: "stays_up", word: "They stay in orbit and do not land", kind: "tick", more: true, write: (f, v) => (v === true ? { ...(f as Doc), stays_up: true } : (setAt(f, "stays_up", undefined) ?? f)) },
];
function without(f: Json, key: string): Json {
  const { [key]: _, ...ship } = getAt(f, "ship") as Doc;
  return { ...(f as Doc), ship };
}
function landing(f: Json, to: Record<string, number> | undefined): Json {
  return to ? (setAt(f, "ship.landing", { ...to, spare: num(getAt(f, "ship.landing.spare")) }) ?? f) : without(f, "landing");
}

const LANDS: readonly FieldRow[] = [place("plan.flying.lands.lat_deg", "Lands at, latitude", 90), place("plan.flying.lands.lon_deg", "longitude", 180)];
const NAMED: readonly FieldRow[] = [words("name", "Name", 60), words("about", "What happens", 400, { optional: true, write: (s, v) => ({ ...(s as Doc), about: say(v) }) } as Partial<FieldRow>)];

const STEP: readonly FieldRow[] = [
  ...NAMED,
  { at: "starts", word: "First launch (moves the whole step)", kind: "date", read: (s) => ymd(num(planOf(s)?.starts_s)), write: (s, v) => setAt(s, "plan.starts_s", onDay(v, num(planOf(s)?.starts_s))) ?? s },
  figure("stores", "Fuel stores in orbit", {
    most: 1000,
    read: (s) => planOf(s)?.stores?.count ?? 0,
    write: (s, v) => {
      const [p, n] = [planOf(s), Math.round(num(v))];
      if (!p) return s;
      const { stores, ...rest } = p;
      return { ...(s as Doc), plan: (n ? { ...rest, stores: stores ? { ...stores, count: n } : newStores(p, n) } : rest) as unknown as Json };
    },
  }),
  ...([["tanker_load_t", "One tanker brings", { ...t }], ["holds_t", "One store holds", { ...t, more: true }], ["boils_pct_day", "Boiled away in a day, %", { most: 100, more: true }]] as const).map(([k, word, more]) =>
    // With no store there is nothing to fill, so nothing to say about it.
    figure(`plan.stores.${k}`, word, { ...more, write: (s, v) => (planOf(s)?.stores ? (setAt(s, `plan.stores.${k}`, num(v)) ?? s) : s) }),
  ),
  place("plan.flying.pads.0.lat_deg", "Launches from, latitude", 90),
  place("plan.flying.pads.0.lon_deg", "longitude", 180),
  ...LANDS,
  design("plan.flying.tanker", "Tanker design"),
  design("plan.flying.store", "Fuel store design"),
];

const HOME: readonly FieldRow[] = [
  ...NAMED,
  {
    at: "came",
    word: "Which ships come home",
    kind: "pick",
    optional: true,
    options: (doc) => stepsOf(doc).filter((s) => s.kind !== "home").flatMap((s) => (s.plan?.fleets ?? []).filter((f) => !f.stays_up).map((f) => ({ value: `${s.id}/${f.id}`, word: `${f.name}, ${s.name}` }))),
    read: (s) => {
      const c = planOf(s)?.flying?.came;
      return c ? `${c.step}/${c.fleet}` : undefined;
    },
    write: (s, v) => {
      const f = planOf(s)?.flying;
      if (!f) return s;
      const { came: _, ...rest } = f;
      const at = say(v).lastIndexOf("/");
      return setAt(s, "plan.flying", { ...rest, ...(at > 0 ? { came: { step: say(v).slice(0, at), fleet: say(v).slice(at + 1) } } : {}) } as unknown as Json) ?? s;
    },
  },
  ...LANDS,
];

const summary = (s: Json): string => {
  const p = planOf(s);
  const n = (p?.fleets ?? []).reduce((a, f) => a + num(f.ship.count), 0);
  return [say(getAt(s, "name")), p ? `${n} ${n === 1 ? "ship" : "ships"}, ${ymd(p.starts_s + (Number.isFinite(firstLeaves(p)) ? firstLeaves(p) : 0) * DAY).slice(0, 4)}` : ""].filter(Boolean).join(": ");
};
const fleets: NonNullable<MadePart["items"]> = { at: "plan.fleets", word: "ships", most: 12, blank: () => newFleet() as unknown as Json, sheet: FLEET, summary: (f) => `${num(getAt(f, "ship.count"))} × ${say(getAt(f, "name"))}` };

// --- In order --------------------------------------------------------------------------------------------------------

const free = (word: string, taken: ReadonlySet<string>): string => {
  for (let n = 1; ; n++) if (!taken.has(`${word}-${n}`)) return `${word}-${n}`;
};

/** A draft's document in order: one list, every step and fleet with an id, a new step taking its days, pads and landing
 * place from the one before it, and the tankers' last day moving with the first ship's. */
export function settlePlan(raw: Doc, here: PlanHere, was?: Doc): Doc {
  const { home, figures: _, ...doc } = copy(raw);
  const list: DraftStep[] = [...stepsOf(doc), ...((Array.isArray(home) ? home : []) as unknown as DraftStep[]).map((s) => ({ ...s, kind: "home" as const }))].map((s) => ({ ...s, kind: s.kind === "home" ? "home" : "step" }));
  const world = (a: unknown) => here.worlds.find((w) => w.value === a);
  // A pack's Earth is this campaign's Earth, under an address of its own.
  const held = (a: unknown) => worldHere(here.worlds.map((w) => w.value), say(a)) ?? say(a);
  const moved = !!was && (held(was.from) !== held(doc.from) || held(was.to) !== held(doc.to));
  Object.assign(doc, { from: held(doc.from), to: held(doc.to) });
  const [from, to] = [world(doc.from), world(doc.to)];
  const ids = new Set(list.map((s) => s.id).filter(Boolean));
  list.forEach((s, i) => {
    if (!s.id) ids.add((s.id = free("step", ids)));
    const before = list.slice(0, i).reverse().find((x) => x.plan && x.kind === s.kind) ?? list.slice(0, i).reverse().find((x) => x.plan);
    const p = (s.plan ??= { starts_s: null as unknown as number, up_days_before: s.kind === "home" ? 0 : 4, fleets: [newFleet()] });
    const own = new Set(p.fleets.map((f) => f.id ?? "").filter(Boolean));
    for (const f of p.fleets) if (!f.id) own.add((f.id = free("ships", own)));
    if (typeof p.starts_s !== "number") {
      const last = before?.plan;
      p.starts_s = last ? Math.round(last.starts_s + Math.max(...last.fleets.map((f) => f.lands_day), 0) * DAY) : (parseDate(YMD, ymd(here.at_s)) ?? 0);
    }
    const [leaves, comes] = s.kind === "home" ? [to, from] : [from, to];
    if (!p.flying && before?.plan?.flying && before.kind === s.kind) {
      const { came: _c, ...same } = copy(before.plan.flying);
      p.flying = { ...same, lands: { ...same.lands, first: same.lands.first + before.plan.fleets.reduce((a, f) => a + f.ship.count, 0) } };
    } else if (!p.flying && leaves?.radius_m) p.flying = flyingFrom(leaves, comes);
    else if (p.flying && moved && leaves?.radius_m) {
      // Another world: the orbits are its own; the places stay as typed.
      const { circles: _o, ...rest } = p.flying;
      const next = flyingFrom(leaves, comes);
      p.flying = { ...rest, orbit: next.orbit, ...(next.circles ? { circles: next.circles } : {}) };
    }
    const old = was && planOf(stepsOf(was).find((x) => x.id === s.id));
    if (p.stores && old?.stores && p.fleets.length && old.fleets.length && p.stores.to_day === old.stores.to_day) {
      const by = firstLeaves(p) - firstLeaves(old);
      if (by) p.stores.to_day = Math.max(p.stores.from_day + 1, p.stores.to_day + by);
    }
  });
  const outs = list.filter((s) => s.kind === "step");
  for (const s of list) {
    const came = s.plan?.flying?.came;
    if (came && typeof came.fleet === "number") came.fleet = outs.find((x) => x.id === came.step)?.plan?.fleets[came.fleet]?.id ?? came.fleet;
  }
  return { ...doc, steps: list as unknown as Json[] };
}

/** The record a draft is: its steps, and its trips home when it has any. */
export function keptPlan(doc: Doc): Doc {
  const bare = (s: DraftStep) => {
    const { kind: _, ...rest } = s;
    return rest as unknown as Json;
  };
  const list = stepsOf(doc);
  const home = list.filter((s) => s.kind === "home");
  return { ...doc, steps: list.filter((s) => s.kind !== "home").map(bare), ...(home.length ? { home: home.map(bare) } : {}) };
}
/** Whether a draft says enough to be worked out and drawn. */
export const planTells = (doc: Doc): boolean => stepsOf(doc).some((s) => s.kind !== "home") && stepsOf(doc).every((s) => s.plan?.fleets.length);

/** What is wrong with a plan being made. Broken is what the screen would refuse or could not draw; the rest is advice. */
export function planDraftFaults(doc: Doc): Fault[] {
  const out: Fault[] = [];
  const broken = (words: string, more: Partial<Fault> = {}) => out.push({ level: "broken", words, ...more });
  const warned = (words: string, more: Partial<Fault> = {}) => out.push({ level: "warned", words, ...more });
  if (!say(doc.name).trim()) broken("It needs a name", { field: "name" });
  if (!say(doc.answer).includes("{launches}")) broken("Keep {launches} in the answer: the count goes there", { field: "answer" });
  if (!say(doc.from)) broken("Choose where it leaves from", { field: "from" });
  if (!say(doc.to)) broken("Choose where it goes", { field: "to" });
  else if (doc.to === doc.from) broken("It leaves from where it goes", { field: "to" });
  const steps = stepsOf(doc);
  if (!steps.some((s) => s.kind !== "home")) broken("It needs a step: add one");
  steps.forEach((s, i) => {
    if (!say(s.name).trim()) broken("It needs a name", { at: [i], field: "name" });
    const p = s.plan;
    if (!p?.fleets.length) return broken("It needs some ships", { at: [i] });
    p.fleets.forEach((f, k) => {
      if (!say(f.name).trim()) broken("Say what these ships are", { at: [i, k], field: "name" });
      if (f.lands_day <= num(f.ship.leaves_day)) warned("They land before they leave", { at: [i, k], field: "lands" });
      if (s.kind !== "home" && num(f.ship.leaves_day) < p.up_days_before) warned("They leave before the first launch", { at: [i, k], field: "leaves" });
    });
    const came = p.flying?.came;
    if (s.kind === "home" && !came) warned("Choose which ships come home", { at: [i], field: "came" });
    else if (came && !steps.find((x) => x.id === came.step)?.plan?.fleets.some((f) => f.id === came.fleet)) warned("The ships it brought home are gone from the plan", { at: [i], field: "came" });
  });
  // Whatever else the reader would refuse stops Save too, so nothing saved can go missing.
  if (!out.some((f) => f.level === "broken")) for (const w of checkScenario({ ...keptPlan(doc), id: say(doc.id) || "plan" })) broken(w);
  return out;
}

/** The kinds table's row for a mission plan. `here` is read each time, so the picks follow the open system. */
export function planKind(here: () => PlanHere): MakeKind {
  const worlds = (_d: Doc, holds: unknown) => (holds as PlanHolds).worlds;
  const blank = (kind: "step" | "home", name: string) => (): Json => ({ kind, id: "", name, about: "" });
  return {
    id: "plan",
    word: "plan",
    key: "scenarios",
    name_at: "name",
    screen: "scenarios",
    blank: () => ({ schema: SCENARIO_SCHEMA, name: "", answer: "{launches} launches in all", about: "", from: "", to: "", steps: [blank("step", "The first ships")()] }),
    sheet: [
      words("name", "Name", 80),
      words("answer", "The answer; {launches} and {people} are filled in", 160),
      words("about", "About it", 400, { optional: true, write: (d, v) => ({ ...(d as Doc), about: say(v) }) } as Partial<FieldRow>),
      { at: "from", word: "Leaves from", kind: "pick", options: worlds },
      { at: "to", word: "Goes to", kind: "pick", options: worlds },
    ],
    parts: {
      at: "steps",
      word: "Steps",
      most: 24,
      kind_at: "kind",
      kinds: [
        { kind: "step", word: "Step", blank: blank("step", "Next ships"), sheet: STEP, summary, items: fleets },
        { kind: "home", word: "Trip home", blank: blank("home", "Coming home"), sheet: HOME, summary, items: fleets },
      ],
    },
    // The design list the app has read, else what the packs bring.
    holds: (packs: readonly PackDoc[]): PlanHolds => {
      const h = here();
      return { worlds: h.worlds, ships: h.ships.length ? h.ships : packShipDesigns(packs).map((d) => ({ value: `design:${d.design.id}`, word: d.design.name || d.design.id })) };
    },
    check: (doc) => planDraftFaults(doc),
    settle: (doc, was) => settlePlan(doc, here(), was),
    kept: keptPlan,
  };
}

/** A draft as the plan the screen counts and draws. */
export const planDrawn = (doc: Doc): Scenario => keptPlan(doc) as unknown as Scenario;
