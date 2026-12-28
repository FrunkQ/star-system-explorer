// The ship manifest and crew roster (track MC): who and what is aboard a ship, station or site. Everyone and
// everything aboard is a record actor (kind `person` or `cargo`) with an `aboard.on` link to where it is, kept by the
// base manifest pack (`sse.base-manifest`). Moving someone is one dated change; the history keeps where they were.
// Nothing here names a game: roles, kinds of being and goods are words, and the life support rates are pack data
// per kind of being, so a kind with no rates says so rather than borrowing a human's.
import { keyOf } from "./address.ts";
import type { Json } from "./json.ts";
import { writerWords, type KeptChange, type RecordRead, type ShipLogEntry } from "./constructs.ts";
import { YEAR_S } from "./intent.ts";
import { sayNumber } from "./figures.ts";

/** The kept kinds the manifest reads and writes. */
export const ABOARD = {
  on: "aboard.on",
  role: "aboard.role",
  state: "aboard.state",
  being: "aboard.being",
  age: "aboard.age",
  what: "aboard.what",
  amount: "aboard.amount",
  unit: "aboard.unit",
  recycled: "life_support.recycled",
} as const;

/** The two kinds of entry. Any other actor kind with an `aboard.on` link is listed with the cargo, by its own kind. */
export const PERSON = "person";
export const CARGO = "cargo";

export const STATES = ["awake", "cold_sleep", "missing", "dead"] as const;
export type AboardState = (typeof STATES)[number];
export const STATE_WORDS: Record<AboardState, string> = { awake: "awake", cold_sleep: "in cold sleep", missing: "missing", dead: "dead" };

/** One person or lot, read from the record. Times are campaign seconds. */
export interface AboardEntry {
  address: string;
  name: string;
  kind: string;
  on?: string;
  role?: string;
  state: AboardState;
  being?: string;
  /** Own age when it was last set, and when. */
  age_yr?: number;
  age_set_s?: number;
  what?: string;
  amount?: number;
  unit?: string;
  /** Every change to `aboard.state` and `aboard.on`, oldest first, for ageing and the log. */
  states: KeptChange[];
  moves: KeptChange[];
}

const text = (v: Json | null | undefined): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);
const num = (v: Json | null | undefined): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** An entry from an actor and its record. */
export function entryFrom(actor: { address: string; name: string; kind: string }, rec: RecordRead | null): AboardEntry {
  const k = (kind: string) => rec?.kept.find((x) => x.kind === kind);
  const state = text(k(ABOARD.state)?.value);
  const age = k(ABOARD.age);
  const last = age?.history[age.history.length - 1];
  return {
    address: actor.address,
    name: actor.name,
    kind: actor.kind,
    ...(text(k(ABOARD.on)?.value) ? { on: text(k(ABOARD.on)?.value)! } : {}),
    ...(text(k(ABOARD.role)?.value) ? { role: text(k(ABOARD.role)?.value)! } : {}),
    state: (STATES as readonly string[]).includes(state ?? "") ? (state as AboardState) : "awake",
    ...(text(k(ABOARD.being)?.value) ? { being: text(k(ABOARD.being)?.value)! } : {}),
    ...(num(age?.value) !== undefined ? { age_yr: num(age?.value)! / Number(YEAR_S), age_set_s: last?.at_s ?? 0 } : {}),
    ...(text(k(ABOARD.what)?.value) ? { what: text(k(ABOARD.what)?.value)! } : {}),
    ...(num(k(ABOARD.amount)?.value) !== undefined ? { amount: num(k(ABOARD.amount)?.value)! } : {}),
    ...(text(k(ABOARD.unit)?.value) ? { unit: text(k(ABOARD.unit)?.value)! } : {}),
    states: k(ABOARD.state)?.history ?? [],
    moves: k(ABOARD.on)?.history ?? [],
  };
}

/** Who and what is aboard `place` now: people and cargo apart, each by name. */
export function aboard(entries: readonly AboardEntry[], place: string): { people: AboardEntry[]; cargo: AboardEntry[] } {
  const here = entries.filter((e) => e.on === place);
  const by = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return {
    people: here.filter((e) => e.kind === PERSON).sort((a, b) => by(a.name, b.name)),
    cargo: here.filter((e) => e.kind !== PERSON).sort((a, b) => by(a.name, b.name)),
  };
}

/** Does this person draw on the stores and grow older? Awake and missing people do (missing is not known dead). */
export function living(s: AboardState): boolean {
  return s === "awake" || s === "missing";
}

/**
 * A person's own age at `now_s`: the age last set, plus the campaign time since then that they spent awake (or
 * missing). Cold sleep and death stop the clock. Fudge register: cold sleep stops ageing entirely, and time dilation
 * on fast voyages is not applied yet (it joins when voyages record ship time).
 */
export function ageNow(e: AboardEntry, now_s: number): number | undefined {
  if (e.age_yr === undefined) return undefined;
  const from = e.age_set_s ?? 0;
  if (now_s <= from) return e.age_yr;
  // The state in force at `from`, then each change after it.
  let state: AboardState = "awake";
  for (const c of e.states) if (c.at_s <= from && typeof c.value === "string") state = c.value as AboardState;
  let t = from;
  let lived = 0;
  for (const c of e.states) {
    if (c.at_s <= from || c.at_s > now_s) continue;
    if (living(state)) lived += c.at_s - t;
    t = c.at_s;
    if (typeof c.value === "string") state = c.value as AboardState;
  }
  if (living(state)) lived += now_s - t;
  return e.age_yr + lived / Number(YEAR_S);
}

// ---- Life support ----

export interface LifeSupportRate {
  oxygen_kg_day?: number;
  water_kg_day?: number;
  food_kg_day?: number;
  recyclable?: string[];
  why?: string;
  src?: string;
  check?: string;
}
export interface LifeSupportPack {
  rates: Record<string, LifeSupportRate>;
  store_words: Record<string, string[]>;
  /** The headings the stores are read out under, in order, each naming its stores (base pack: air and supplies). */
  headings?: Record<string, string[]>;
  sources?: Record<string, string>;
}
export const STORES = ["oxygen", "water", "food"] as const;
export type Store = (typeof STORES)[number];
/** Used when no pack on the stack gives headings: one heading per store, so nothing is hidden. */
const STORE_HEADINGS: Record<string, string[]> = { oxygen: ["oxygen"], water: ["water"], food: ["food"] };

/** Read a pack's `provides.other.life_support`, top of the stack winning per kind of being. */
export function lifeSupportFrom(packs: readonly Json[]): LifeSupportPack {
  const out: LifeSupportPack = { rates: {}, store_words: {}, headings: {}, sources: {} };
  for (const p of packs) {
    const ls = (p as { provides?: { other?: { life_support?: Partial<LifeSupportPack> } } })?.provides?.other?.life_support;
    if (!ls) continue;
    Object.assign(out.rates, ls.rates ?? {});
    Object.assign(out.store_words, ls.store_words ?? {});
    // A pack that gives headings replaces the ones below it whole: two packs' headings mixed could list a store twice.
    if (ls.headings && Object.keys(ls.headings).length) out.headings = { ...ls.headings };
    Object.assign(out.sources!, ls.sources ?? {});
  }
  return out;
}

/** Which store a lot is, from its `aboard.what` and the pack's words; none for ordinary goods. */
export function storeOf(what: string | undefined, words: Record<string, string[]>): Store | undefined {
  const w = (what ?? "").trim().toLowerCase();
  if (!w) return undefined;
  return STORES.find((s) => s === w || (words[s] ?? []).includes(w));
}

/** A lot's mass in kg, when its unit is a mass the manifest knows (kg or t); none for counts and volumes. */
export function massKg(amount: number | undefined, unit: string | undefined): number | undefined {
  if (amount === undefined) return undefined;
  const u = (unit ?? "").trim().toLowerCase();
  if (u === "kg") return amount;
  if (u === "t" || u === "tonne" || u === "tonnes") return amount * 1000;
  return undefined;
}

export interface StoreDays {
  store: Store;
  kg: number;
  /** Net use a day by everyone aboard who draws on it, after recycling. */
  use_kg_day: number;
  /** Days left; null when nobody aboard uses it at a known rate. */
  days: number | null;
}
/** One heading of the readout (air, supplies): its stores, and how long it lasts. */
export interface HeadingDays {
  heading: string;
  stores: Store[];
  kg: number;
  /** Days until the first of its stores runs out; null when nobody aboard uses any of them at a known rate. */
  days: number | null;
  /** The store that runs out first under this heading, when it has more than one store in use. */
  first?: Store;
}
export interface LifeSupport {
  stores: StoreDays[];
  /** The stores grouped under the pack's headings (air, supplies), in the pack's order. */
  headings: HeadingDays[];
  /** The store that runs out first, and when. */
  first?: { store: Store; days: number };
  /** People drawing on the stores, and those whose kind of being has no rates (named by kind). */
  drawing: number;
  unrated: { being: string; count: number }[];
  /** Lots of a store whose unit is not a mass (left out of the sums). */
  unweighed: string[];
}

/**
 * Days of life support aboard: each store's mass over the net daily use of everyone living aboard (awake or
 * missing), at their kind of being's rates, less the recycled share for stores the rates mark recyclable. A person
 * whose kind of being is not stated is taken as `defaultBeing` (the screen says so); a kind with no rates is counted
 * apart and named, never given another kind's.
 */
export function lifeSupport(people: readonly AboardEntry[], cargo: readonly AboardEntry[], ls: LifeSupportPack, recycled = 0, defaultBeing = "human"): LifeSupport {
  const share = Math.min(1, Math.max(0, recycled));
  const use: Record<Store, number> = { oxygen: 0, water: 0, food: 0 };
  const unrated = new Map<string, number>();
  let drawing = 0;
  for (const p of people) {
    if (!living(p.state)) continue;
    const being = p.being ?? defaultBeing;
    const r = ls.rates[being.toLowerCase()];
    if (!r) {
      unrated.set(being, (unrated.get(being) ?? 0) + 1);
      continue;
    }
    drawing++;
    for (const s of STORES) {
      const day = r[`${s}_kg_day` as const] ?? 0;
      use[s] += (r.recyclable ?? []).includes(s) ? day * (1 - share) : day;
    }
  }
  const kg: Record<Store, number> = { oxygen: 0, water: 0, food: 0 };
  const unweighed: string[] = [];
  for (const c of cargo) {
    const s = storeOf(c.what ?? c.name, ls.store_words);
    if (!s) continue;
    const m = massKg(c.amount, c.unit);
    if (m === undefined) unweighed.push(c.name);
    else kg[s] += m;
  }
  const stores = STORES.map((s) => ({ store: s, kg: kg[s], use_kg_day: use[s], days: use[s] > 0 ? kg[s] / use[s] : null }));
  const timed = stores.filter((s) => s.days !== null).sort((a, b) => a.days! - b.days!);
  const given = { ...(ls.headings && Object.keys(ls.headings).length ? ls.headings : STORE_HEADINGS) };
  // A store no heading names keeps a heading of its own, so grouping never hides one.
  for (const s of STORES) if (!Object.values(given).some((n) => n.includes(s))) given[s] = [s];
  const headings: HeadingDays[] = Object.entries(given).map(([heading, names]) => {
    const own = stores.filter((s) => names.includes(s.store));
    const out = own.filter((s) => s.days !== null).sort((a, b) => a.days! - b.days!);
    return {
      heading,
      stores: own.map((s) => s.store),
      kg: own.reduce((t, s) => t + s.kg, 0),
      days: out.length ? out[0]!.days : null,
      ...(out.length > 1 ? { first: out[0]!.store } : {}),
    };
  });
  return {
    stores,
    headings,
    ...(timed.length ? { first: { store: timed[0]!.store, days: timed[0]!.days! } } : {}),
    drawing,
    unrated: [...unrated].map(([being, count]) => ({ being, count })).sort((a, b) => (a.being < b.being ? -1 : 1)),
    unweighed,
  };
}

// ---- New entries ----

/** A record id for a new entry from its name, unique among `taken` addresses ("Ada Moss" is `ada-moss`, then `ada-moss-2`). */
export function entryId(name: string, taken: readonly string[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "entry";
  const ids = new Set(taken.map((a) => keyOf(a)));
  if (!ids.has(base)) return base;
  let n = 2;
  while (ids.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** The kept values a new person or lot starts with, as kind and value pairs, blanks left out. */
export function startingValues(kind: string, on: string, f: { role?: string; being?: string; age_yr?: number; state?: AboardState; what?: string; amount?: number; unit?: string }): [string, Json][] {
  const out: [string, Json][] = [[ABOARD.on, on]];
  const t = (k: string, v: string | undefined) => v?.trim() && out.push([k, v.trim()]);
  if (kind === PERSON) {
    t(ABOARD.role, f.role);
    t(ABOARD.being, f.being);
    if (f.age_yr !== undefined && Number.isFinite(f.age_yr)) out.push([ABOARD.age, f.age_yr * Number(YEAR_S)]);
    if (f.state && f.state !== "awake") out.push([ABOARD.state, f.state]);
  } else {
    t(ABOARD.what, f.what);
    if (f.amount !== undefined && Number.isFinite(f.amount)) out.push([ABOARD.amount, f.amount]);
    t(ABOARD.unit, f.unit);
  }
  return out;
}

/**
 * How many people are aboard a construct, the one number every screen reads (the card, the ship's log, the "At
 * world" card): the roster's count of people aboard and not dead or missing when the ship has a roster, else the
 * template's starting figure `construct.crew`. The templates' complement and berths (e.g. `traveller.crew`,
 * `traveller.berths`) are design figures, not people aboard, and are never read here.
 */
export function crewAboard(subject: { address: string; facts: readonly { field: string; value?: unknown }[] }, roster: readonly AboardEntry[] | null): number | undefined {
  const here = roster ? aboard(roster, subject.address).people : [];
  if (here.length) return here.filter((p) => p.state !== "dead" && p.state !== "missing").length;
  const v = subject.facts.find((f) => f.field === "construct.crew")?.value;
  return typeof v === "number" ? v : undefined;
}

// ---- Fuel aboard (MC4, Alex 24 Nov: "fuel gauge (and an edit fuel) to top up"): how full each tank is now ----
// Kept values on the construct (base manifest pack, fuel.*), changed in play like what is aboard, each change dated with
// its reason (so the ship's log reads "Jump fuel: 0 (-19.8) · jump to Regina"). The kernel's ship already reads both
// ("propellant now, default full"; a jump drive's "fuel aboard now"), so a voyage planned from `fuelNow` starts from
// what is in the tanks.

export const FUEL_FIELDS = { propellant: "fuel.propellant", jump: "fuel.jump" } as const;
export type FuelTank = keyof typeof FUEL_FIELDS;
/** Kilograms per tonne: the kept fuel levels hold kg (the fact table's SI); the gauges and voyage panels speak tonnes. */
export const KG_PER_T = 1000;
/** Words for the manifest's kept kinds on a ship's own record, for its log. */
export const MANIFEST_WORDS: Record<string, string> = { [FUEL_FIELDS.propellant]: "Reaction mass", [FUEL_FIELDS.jump]: "Jump fuel", "life_support.recycled": "Recycled share", "picture.own": "Pictures", "picture.shown": "Opens on", "construct.design": "Design", "construct.state": "State" };

export interface FuelGauge {
  tank: FuelTank;
  /** What is in it, for the label ("deuterium", "hydrogen"). */
  fuel: string;
  full_t: number;
  now_t: number;
  /** now / full, 0 to 1. */
  share: number;
}

/** The ship's numbers this needs: the kernel's ship (nav) record. */
export interface FuelShip {
  wet_t: number;
  dry_t: number;
  propellant_t?: number;
  fuels?: string[];
  /** Its faster-than-light drive's own tank; that fuel is kept as `fuel.jump` whatever the drive. */
  ftl?: { tank_t?: number; fuel_t?: number; fuel?: string } | null;
}

const level = (kg: unknown, full: number) => (typeof kg === "number" && Number.isFinite(kg) ? Math.max(0, Math.min(full, kg / KG_PER_T)) : full);

/** A gauge per tank the ship has (reaction mass, and jump fuel when it has a jump drive); kept levels, else full. */
export function fuelGauges(ship: FuelShip, kept: (field: string) => unknown): FuelGauge[] {
  const out: FuelGauge[] = [];
  const full = Math.max(0, ship.wet_t - ship.dry_t);
  if (full > 0) {
    const now = level(kept(FUEL_FIELDS.propellant), full);
    out.push({ tank: "propellant", fuel: ship.fuels?.join(" and ") || "propellant", full_t: full, now_t: now, share: now / full });
  }
  const j = ship.ftl;
  if (j && j.tank_t && j.tank_t > 0) {
    const now = level(kept(FUEL_FIELDS.jump), j.tank_t);
    out.push({ tank: "jump", fuel: j.fuel || "jump fuel", full_t: j.tank_t, now_t: now, share: now / j.tank_t });
  }
  return out;
}

/** The ship as it is now, for planning: its own record with the tanks at the kept levels. */
export function fuelNow<S extends FuelShip>(ship: S, kept: (field: string) => unknown): S {
  const g = fuelGauges(ship, kept);
  const prop = g.find((x) => x.tank === "propellant");
  const jump = g.find((x) => x.tank === "jump");
  return { ...ship, ...(prop ? { propellant_t: prop.now_t } : {}), ...(jump && ship.ftl ? { ftl: { ...ship.ftl, fuel_t: jump.now_t } } : {}) };
}

/** Tonnes in words, to a sensible precision. */
export function tonnesWords(t: number): string {
  return t >= 100 ? `${Math.round(t)} t` : `${sayNumber(t, 0, { decimals: t >= 10 ? 1 : 2 })} t`;
}

/** A ship's full numbers from the kernel: a stock id or a pack ship resolved (ship_at_world with no worlds). */
export async function shipRecordOf(session: { shipAtWorld(a: import("./ship-at-world.ts").ShipAtWorldAsk): Promise<{ ok: true; report: { ship: unknown } } | { ok: false; message: string }> }, nav: string | import("./route.ts").NavShip): Promise<{ ok: true; ship: Record<string, unknown> } | { ok: false; message: string }> {
  const r = await session.shipAtWorld({ fixture: "sol", ship: nav, worlds: [] });
  return r.ok ? { ok: true, ship: r.report.ship as Record<string, unknown> } : r;
}

// ---- The ship's log, aboard (MC5): who and what came aboard, left, and changed state while aboard ----

/**
 * Log lines for `place` from everyone and everything that was ever aboard it, oldest first: came aboard (from where),
 * left (for where), and a person's state changing while aboard (cold sleep, missing, dead, awake again). Read from the
 * entries' own dated histories, so the log cannot drift from what happened. `placeName` names a ship or place.
 */
export function aboardLog(place: string, entries: readonly AboardEntry[], yr: (at_s: number) => number, placeName: (address: string) => string): ShipLogEntry[] {
  const out: ShipLogEntry[] = [];
  const who = (e: AboardEntry) => (e.kind === CARGO ? `${e.name}${e.amount !== undefined ? ` (${e.amount}${e.unit ? ` ${e.unit}` : ""})` : ""}` : e.name);
  for (const e of entries) {
    let prev: string | undefined;
    const spans: [number, number][] = [];
    let since: number | undefined;
    for (const m of [...e.moves].sort((a, b) => a.at_s - b.at_s)) {
      const on = text(m.value);
      if (on === place && prev !== place) {
        out.push({ at_yr: yr(m.at_s), what: "aboard", text: `${who(e)} came aboard${prev ? ` from ${placeName(prev)}` : ""}`, who: writerWords(m.writer), ...(m.reason ? { why: m.reason } : {}), key: ABOARD.on });
        since = m.at_s;
      } else if (prev === place && on !== place) {
        out.push({ at_yr: yr(m.at_s), what: "aboard", text: `${who(e)} left${on ? ` for ${placeName(on)}` : ""}`, who: writerWords(m.writer), ...(m.reason ? { why: m.reason } : {}), key: ABOARD.on });
        if (since !== undefined) spans.push([since, m.at_s]);
        since = undefined;
      }
      prev = on;
    }
    if (since !== undefined) spans.push([since, Infinity]);
    // A state change counts for this place when it happened while aboard (or the entry was made with it, aboard).
    const states = [...e.states].sort((a, b) => a.at_s - b.at_s);
    states.forEach((c, i) => {
      if (i === 0 && text(c.value) === "awake") return;
      if (!spans.some(([a, b]) => c.at_s >= a && c.at_s < b)) return;
      const s = text(c.value) as AboardState | undefined;
      out.push({ at_yr: yr(c.at_s), what: "aboard", text: `${e.name} ${s && STATE_WORDS[s] ? `is ${STATE_WORDS[s]}` : "changed state"}`, who: writerWords(c.writer), ...(c.reason ? { why: c.reason } : {}), key: ABOARD.state });
    });
  }
  return out.sort((a, b) => a.at_yr - b.at_yr);
}

// ---- The players' card for the party's ship (MC8): what the table knows is aboard, from the seat's own scene ----

/** One entry as a seat sees it: what its scene discloses, nothing more. A fact still to be learned is `undefined`. */
export interface SeenEntry {
  address: string;
  name: string;
  /** person, cargo, or "aboard" when the scene shows neither a person's nor a lot's facts. */
  kind: "person" | "cargo" | "aboard";
  role?: string;
  being?: string;
  state?: AboardState;
  what?: string;
  amount?: number;
  unit?: string;
}

type SeenSubject = { address: string; facts: readonly { field: string; value?: unknown; placeholder?: string }[] };

/**
 * Who and what a seat sees aboard `ship`, from its own audience's scene (the kernel has already left out what the
 * table does not know, and named what is still to be learned with a placeholder). A seat's scene carries no actor
 * kinds, so a person is told by a person's facts (role, kind of being, state, age) and a lot by a lot's (what,
 * amount, unit); an entry showing neither is listed as "aboard".
 */
export function seenAboard(subjects: readonly SeenSubject[], ship: string): { people: SeenEntry[]; cargo: SeenEntry[]; other: SeenEntry[] } {
  const out = { people: [] as SeenEntry[], cargo: [] as SeenEntry[], other: [] as SeenEntry[] };
  for (const s of subjects) {
    const f = (k: string) => s.facts.find((x) => x.field === k);
    const v = (k: string) => f(k)?.value;
    if (v(ABOARD.on) !== ship) continue;
    const has = (ks: string[]) => ks.some((k) => f(k) !== undefined);
    const kind: SeenEntry["kind"] = has([ABOARD.what, ABOARD.amount, ABOARD.unit]) ? "cargo" : has([ABOARD.role, ABOARD.being, ABOARD.state, ABOARD.age]) ? "person" : "aboard";
    const str = (k: string) => (typeof v(k) === "string" && (v(k) as string).trim() ? (v(k) as string) : undefined);
    const state = str(ABOARD.state);
    const e: SeenEntry = {
      address: s.address,
      name: str("name") ?? "someone unnamed",
      kind,
      ...(str(ABOARD.role) ? { role: str(ABOARD.role)! } : {}),
      ...(str(ABOARD.being) ? { being: str(ABOARD.being)! } : {}),
      ...(state && (STATES as readonly string[]).includes(state) ? { state: state as AboardState } : {}),
      ...(str(ABOARD.what) ? { what: str(ABOARD.what)! } : {}),
      ...(typeof v(ABOARD.amount) === "number" ? { amount: v(ABOARD.amount) as number } : {}),
      ...(str(ABOARD.unit) ? { unit: str(ABOARD.unit)! } : {}),
    };
    (kind === "person" ? out.people : kind === "cargo" ? out.cargo : out.other).push(e);
  }
  const by = (a: SeenEntry, b: SeenEntry) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  out.people.sort(by);
  out.cargo.sort(by);
  out.other.sort(by);
  return out;
}
