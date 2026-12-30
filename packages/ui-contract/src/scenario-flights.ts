// "Fly it" (MS4, handover/design/SSE4-mission-scenarios-design.md): a scenario's worked-out plan written as flight logs,
// in a small pack of the campaign's own. The kernel says when every tanker flies, who is filled where and on how much
// (`fleet_plan` with `days`); this writes each flight down in the shape a pack's own logs have, so the chart, the ground,
// Roll call and the players' screens draw it as they draw any pack's. It works no physics out: the crossings are
// `lambert` courses, which the kernel solves.
//
// The pack names the pack it comes from and what of that pack's it stands for (`flies.leaves_out`), and `withFlown` gives
// the readers the two as one. Take the pack out of the campaign and everything is as it was.
import { dateOf, type Calendar } from "./calendar.ts";
import { sayNumber } from "./figures.ts";
import { CONTENTS, heldFiles } from "./pack-bundle.ts";
import { PACK_FORMAT } from "./pack-check.ts";
import type { PackDoc } from "./physics.ts";
import { constant } from "./sheet.ts";
import { cameFrom, PLAN_CALENDAR, STORE, TANKER, type FleetPlan, type PlannedOrbit, type Scenario, type ScenarioStep, type StepPlan } from "./scenario.ts";

const DAY = constant("day");
const [MINUTE, HOUR] = [60, 3600];

/** A flown plan's own record (`provides.other.flies`). */
export interface Flies {
  /** The pack whose scenario it is, and which. */
  pack: string;
  scenario: string;
  name: string;
  /** The figures it was flown with, where they are not the pack's own. */
  figures: Record<string, number>;
  /** That pack's own flights this plan stands in for, by construct. */
  leaves_out: string[];
  /** The plan as it was flown, where it is one of your own and may have changed since. */
  plan?: string;
}

/** A plan as one line of text, to tell whether it has changed since it was flown (its sliders are made from it). */
export const planText = (sc: Scenario): string => JSON.stringify({ ...sc, figures: undefined });

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);
const otherOf = (p: unknown): Obj | undefined => (isObj(p) && isObj(p.provides) && isObj(p.provides.other) ? p.provides.other : undefined);

/** What a pack in the stack flies, when it is a plan's flights. */
export function fliesOf(pack: unknown): Flies | null {
  const f = otherOf(pack)?.flies;
  return isObj(f) && typeof f.pack === "string" && typeof f.scenario === "string" && Array.isArray(f.leaves_out) ? (f as unknown as Flies) : null;
}

/** The id of the pack a scenario is flown in: one for each, so flying it again replaces it. */
export const flownId = (pack: string, scenario: string): string => `campaign.flies-${`${pack}-${scenario.split(".").pop()}`.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

/** Whether a plan says enough to be flown: where from, where to, and by which orbit. */
export const canFly = (sc: Scenario): boolean => [...sc.steps, ...(sc.home ?? [])].every((s) => s.plan?.flying);

interface Piece {
  from_s: number;
  to_s?: number;
  state: Obj;
  mark: string;
  src: string;
  writer: string;
  why?: string;
}

/** One craft's log being written. */
class Craft {
  pieces: Piece[] = [];
  events: Obj[] = [];
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly craft: string | undefined;
  constructor(id: string, name: string, about: string, craft: string | undefined) {
    [this.id, this.name, this.about, this.craft] = [id, name, about, craft];
  }
  get gcat(): string {
    return this.id.toUpperCase();
  }
  /** From here on it is this; a step that would begin before the last one ended begins a second after it began. */
  is(at: number, state: Obj, why?: string): this {
    const last = this.pieces[this.pieces.length - 1];
    const from_s = last ? Math.max(Math.round(at), last.from_s + 1) : Math.round(at);
    if (last) last.to_s = from_s;
    this.pieces.push({ from_s, state, mark: "estimated", src: "worked-out", writer: "pack", ...(why ? { why } : {}) });
    return this;
  }
  tell(at: number, kind: string, more: Obj = {}): this {
    this.events.push({ at_s: Math.round(at), kind, mark: "estimated", src: "worked-out", writer: "pack", ...more });
    return this;
  }
  stop(at: number, type: string, journey_id: string, more: Obj = {}): this {
    return this.tell(at, "stop", { type, journey_id, ...more });
  }
  stands(at: number, body: string, spot: Spot, why?: string): this {
    return this.is(at, { kind: "landed", body, lat_deg: spot.lat_deg, lon_deg: spot.lon_deg }, why);
  }
  /** Up from the ground and onto an orbit nine minutes later. */
  climbs(at: number, around: string, orbit: PlannedOrbit): this {
    return this.tell(at, "launch").is(at, { kind: "course", course: { kind: "planned", course: "ascent" } }).circles(at + 9 * MINUTE, around, orbit);
  }
  circles(at: number, around: string, orbit: PlannedOrbit): this {
    return this.is(at, { kind: "orbit", around, elements: { ...orbit, epoch_s: Math.round(at) } });
  }
  goes(at: number, to: string, arrive: number): this {
    return this.is(at, { kind: "course", course: { kind: "lambert", to, arrive_s: Math.round(arrive) } });
  }
  joins(at: number, to: Craft): this {
    return this.tell(at, "join", { with: to.id }).is(at, { kind: "docked", to: to.id });
  }
  log(): Obj {
    return { construct: this.id, name: this.name, about: this.about, gcat: this.gcat, pieces: this.pieces, events: [...this.events].sort((a, b) => Number(a.at_s) - Number(b.at_s)) };
  }
}

interface Spot {
  lat_deg: number;
  lon_deg: number;
}

const FUEL = "methane-oxygen";
const n = (x: number) => sayNumber(Math.round(x), 9);
const t1 = (x: number) => Math.round(x * 10) / 10;

/** Everything one flown plan writes. */
class Writing {
  crafts: Craft[] = [];
  launches: { at_s: number; purpose: string; step: string; craft: Craft; vehicle: string; pad: string }[] = [];
  people: Obj[] = [];
  aboard: Obj[] = [];
  /** Each step's ships, by fleet and place in it, so the trip home can take the ship that went out. */
  ships = new Map<string, Craft>();
  /** Who is at the base, first come first. */
  there: { person: string; from_s: number }[] = [];
  readonly sc: Scenario;
  readonly slug: string;
  constructor(sc: Scenario) {
    this.sc = sc;
    this.slug = `fly-${sc.id.split(".").pop()}`;
  }

  craft(key: string, name: string, about: string, drawn: string | undefined): Craft {
    const c = new Craft(`${this.slug}-${key}`, name, about, drawn);
    this.crafts.push(c);
    return c;
  }

  sits(person: string, from_s: number, to_s: number | null, on: { id: string; name: string }, role = "crew"): void {
    this.aboard.push({ person, from_s: Math.round(from_s), to_s: to_s === null ? null : Math.round(to_s), craft: on.name, on: on.id, role, src: "worked-out", mark: "estimated" });
  }

  /** A step out: stores up, tankers round, ships filled and away. */
  out(step: ScenarioStep, a: FleetPlan, base: { id: string; name: string } | null): void {
    const p = step.plan!;
    const f = p.flying!;
    const { from, to } = this.sc;
    const day = (d: number) => p.starts_s + d * DAY;
    const pad = (i: number) => f.pads[i % f.pads.length]!;
    const launch = (at_s: number, purpose: string, craft: Craft, where: { name: string }) => this.launches.push({ at_s, purpose, step: step.id, craft, vehicle: f.vehicle ?? "", pad: where.name });
    const days = a.days ?? { tankers: [], filled: [], boiled_t: [] };

    // The stores go up two days apart, or closer when they must all be there before the first tanker.
    const apart = p.stores ? Math.min(2, Math.max(0.05, (p.stores.from_day - 1) / Math.max(1, a.stores))) : 0;
    const stores = Array.from({ length: a.stores }, (_, i) => {
      const c = this.craft(`${step.id}-store-${i + 1}`, `Fuel store ${i + 1}`, `A tank in orbit for "${step.name}", filled by tankers and emptied by the ships that leave.`, f.store);
      launch(day(i * apart), STORE, c, pad(i));
      return c.climbs(day(i * apart), from, f.orbit);
    });

    // Each tanker stands in the yard for a day between flights, so the yard holds as many as that takes.
    const load = p.stores?.tanker_load_t ?? 0;
    const poured_after = (p.stores?.after_launch_days ?? 0) * DAY;
    const yard: { craft: Craft; free: number; spot: Spot }[] = [];
    days.tankers.forEach((flight, j) => {
      const t = day(flight.day);
      const store = stores[flight.store]!;
      let k = yard.find((x) => x.free <= t);
      if (!k) {
        const at = pad(yard.length);
        const spot = { lat_deg: at.lat_deg + 0.004, lon_deg: at.lon_deg - 0.004 - 0.001 * Math.floor(yard.length / f.pads.length) };
        k = { craft: this.craft(`${step.id}-tanker-${yard.length + 1}`, `Tanker ${yard.length + 1}`, "It carries nothing but propellant: up, across to a store, and home to go again.", f.tanker), free: 0, spot };
        k.craft.stands(day(0), from, spot, "in the yard by its pad");
        yard.push(k);
      }
      const c = k.craft;
      launch(t, TANKER, c, pad(j));
      c.stands(t - 2 * HOUR, from, pad(j)).climbs(t, from, f.orbit);
      c.joins(t + poured_after - HOUR, store).stop(t + poured_after, "unload", step.id, { tonnes: load, resource_key: FUEL, place_id: store.id });
      store.stop(t + poured_after, "load", step.id, { tonnes: load, resource_key: FUEL, from_construct_id: c.id });
      c.circles(t + poured_after + 7 * HOUR, from, f.orbit);
      const back = t + poured_after + 17 * HOUR;
      c.tell(back - 25 * MINUTE, "entry").stands(back, from, k.spot).tell(back, "landing");
      k.free = back + DAY;
    });
    days.boiled_t.forEach((tonnes, i) => {
      const last = Math.max(...days.filled.filter((x) => x.store === i).map((x) => x.day));
      if (tonnes > 0 && Number.isFinite(last)) stores[i]!.stop(day(last) - MINUTE, "vent", step.id, { text: "boiled away while it was kept", tonnes: t1(tonnes), resource_key: FUEL });
    });

    // The ships, in the order they leave.
    const all = p.fleets.flatMap((fleet, k) => Array.from({ length: fleet.ship.count }, (_, i) => ({ fleet, k, i, leave: day((fleet.ship.leaves_day ?? 0) + i * (fleet.ship.every_days ?? 1)), lands: day(fleet.lands_day + i * fleet.lands_every_days) }))).sort((x, y) => x.leave - y.leave || x.k - y.k);
    const crewed: Craft[] = [];
    all.forEach((s, j) => {
      const { fleet, k, i, leave, lands } = s;
      const need = a.ships[k]!;
      const fill = days.filled.find((x) => x.fleet === k && x.ship === i);
      const up = fill ? day(fill.day) - DAY : leave - DAY;
      const about = `${step.about} ${fleet.people ? `${n(fleet.people)} people aboard. ` : ""}From your figures on Mission scenarios.`;
      const c = this.craft(`${step.id}-ship-${j + 1}`, `${step.name}: ${fleet.people ? "crew ship" : fleet.stays_up ? fleet.name : "ship"}${fleet.stays_up ? "" : ` ${j + 1}`}`, about, fleet.craft);
      this.ships.set(`${step.id}/${k}/${i}`, c);
      launch(up, fleet.people ? "crew" : "cargo", c, pad(j));
      c.climbs(up, from, f.orbit);
      if (fleet.stays_up) return;
      if (fill) {
        const store = stores[fill.store]!;
        const at = day(fill.day);
        c.joins(at - 4 * HOUR, store).stop(at, "refuel", step.id, { text: `${n(need.need_t)} t from the store`, fuel_kg: Math.round(need.need_t * 1000), from_construct_id: store.id });
        store.stop(at, "unload", step.id, { tonnes: t1(need.need_t), resource_key: FUEL, place_id: c.id });
        c.circles(Math.min(at + DAY, (at + leave) / 2), from, f.orbit);
      }
      c.stop(leave, "depart", step.id, { text: `${n((lands - leave) / DAY)} days away` }).tell(leave, "burn", { dv_m_s: Math.round(fleet.ship.push_km_s * 1000), propellant_t: t1(need.push_t), why: "out of orbit and on its way" });
      const spot = this.place(f.lands, j);
      // What the engines take off on the way down is what the fuel burned there gives a ship of its weight.
      const touches = fleet.ship.dry_t + fleet.ship.load_t + need.need_t - need.push_t - need.fix_t - need.landing_t;
      // Straight down through the air, or once round first where there is none.
      const there = f.circles ? lands - DAY : lands - 40 * MINUTE;
      c.goes(leave, to, there);
      if (f.circles) c.circles(there, to, f.circles);
      c.stands(lands, to, spot).tell(lands, "landing").tell(lands - 40, "burn", { dv_m_s: Math.round(1000 * fleet.ship.exhaust_km_s * Math.log(1 + need.landing_t / touches)), propellant_t: t1(need.landing_t), why: "down on its engines" });
      c.stop(lands, "arrive", step.id, { duration_s: Math.round(lands - leave) });
      if (fleet.ship.load_t) c.stop(lands + (fleet.ship.climb ? DAY : 3 * DAY), "unload", step.id, { tonnes: fleet.ship.load_t, resource_key: "cargo", ...(base ? { place_id: base.id } : {}) });

      const seats = Array.from({ length: fleet.people }, (_, q) => `${this.slug}-${step.id}-${k + 1}-${i + 1}-${q + 1}`.toUpperCase());
      seats.forEach((id, q) => this.people.push({ id, name: `${step.name}, seat ${q + 1} (not chosen yet)`, being: "human" }));
      // A ship that climbs again takes its people back to the one that stayed up.
      const climb = fleet.ship.climb ? lands + (f.stays_days ?? 7) * DAY : null;
      if (climb !== null) {
        c.climbs(climb, to, f.circles ?? f.orbit).tell(climb, "burn", { dv_m_s: Math.round((fleet.ship.climb?.push_km_s ?? 0) * 1000), propellant_t: t1(need.climb_t), why: "back up, on fuel it brought" });
        crewed.push(c);
      }
      seats.forEach((id) => {
        this.sits(id, up, climb === null ? lands : climb + 12 * HOUR, c);
        if (climb === null && base) {
          this.sits(id, lands, null, base, "at the base");
          this.there.push({ person: id, from_s: lands });
        }
      });
    });

    // What waits in orbit is pushed out by a crew's ship, and brings that crew home.
    all.filter((s) => s.fleet.stays_up).forEach((s, i) => {
      const [c, lander] = [this.ships.get(`${step.id}/${s.k}/${s.i}`)!, crewed[i]];
      if (!lander || !f.circles) return;
      const pair = all.filter((x) => x.fleet.ship.climb)[i]!;
      const climb = pair.lands + (f.stays_days ?? 7) * DAY;
      const home = climb + DAY;
      c.joins(pair.leave - 6 * HOUR, lander).circles(pair.lands - 6 * HOUR, to, f.circles);
      lander.joins(climb + 12 * HOUR, c).circles(home - HOUR, to, f.circles);
      const back = home + 4 * DAY;
      c.goes(home, from, back - 40 * MINUTE).tell(back - 25 * MINUTE, "entry").is(back, { kind: "gone", how: "landed_lost" }, "down in the sea, and picked up");
      for (const seat of this.aboard.filter((x) => x.on === lander.id)) this.sits(String(seat.person), climb + 12 * HOUR, back, c);
    });
  }

  /** A trip home: the ship that went out, filled where it stands. */
  home(step: ScenarioStep, a: FleetPlan, base: { id: string; name: string } | null): void {
    const p = step.plan!;
    const f = p.flying!;
    const { from, to } = this.sc;
    let seats = 0;
    p.fleets.forEach((fleet, k) =>
      Array.from({ length: fleet.ship.count }, (_, i) => i).forEach((i) => {
        const leave = p.starts_s + ((fleet.ship.leaves_day ?? 0) + i * (fleet.ship.every_days ?? 1)) * DAY;
        const lands = p.starts_s + (fleet.lands_day + i * fleet.lands_every_days) * DAY;
        const need = a.ships[k]!;
        const came = f.came ? this.ships.get(`${f.came.step}/${cameFrom(this.sc, f.came)}/${i}`) : undefined;
        const c = came ?? this.craft(`${step.id}-ship-${k + 1}-${i + 1}`, fleet.name, step.about, fleet.craft).stands(leave - 30 * DAY, to, f.pads[0]!);
        c.stop(leave - 20 * DAY, "refuel", step.id, { text: `${n(need.need_t)} t made there`, fuel_kg: Math.round(need.need_t * 1000), ...(base ? { from_construct_id: base.id } : {}) });
        c.stop(leave, "depart", step.id, { text: `for home, ${n((lands - leave) / DAY)} days away` });
        c.climbs(leave, to, f.orbit).goes(leave + 2 * HOUR, from, lands - 40 * MINUTE);
        if (f.ends_up) c.circles(lands - 40 * MINUTE, from, f.circles ?? f.orbit);
        else c.stands(lands, from, this.place(f.lands, i)).tell(lands - 25 * MINUTE, "entry").tell(lands, "landing");
        c.stop(lands, "arrive", step.id, { duration_s: Math.round(lands - leave) });
        // The first who came are the first to go.
        for (const w of this.there.filter((x) => x.from_s < leave).slice(seats, seats + fleet.people)) {
          const stay = this.aboard.find((x) => x.person === w.person && x.on === base?.id && x.to_s === null);
          if (stay) stay.to_s = Math.round(leave);
          this.sits(w.person, leave, lands, c);
        }
        seats += fleet.people;
      }),
    );
  }

  /** Landing places in rows of seven, so that no ship's engines stone another. */
  place(l: NonNullable<StepPlan["flying"]>["lands"], j: number): Spot {
    const i = l.first + j;
    return { lat_deg: l.lat_deg + l.row_deg * Math.floor(i / 7), lon_deg: l.lon_deg + (l.along_deg * (i % 7)) / Math.max(0.05, Math.cos((l.lat_deg * Math.PI) / 180)) };
  }
}

/** What of a pack's own flights a scenario's steps are, and everything that only ever served them: the boosters that threw
 * them, the rockets they stood in. The base stays, whoever builds it. */
export function flownBy(pack: unknown, sc: Scenario): string[] {
  const held = heldFiles(pack);
  const index = held?.("logs/index.json");
  const rows = isObj(index) && Array.isArray(index.logs) ? (index.logs as Obj[]) : [];
  const steps = new Set([...sc.steps, ...(sc.home ?? [])].map((s) => s.id));
  const logs = rows.flatMap((r) => {
    const l = held!(`logs/${String(r.path)}`);
    return isObj(l) ? [l as Obj & { events?: Obj[]; pieces?: { state?: Obj }[] }] : [];
  });
  const out = new Set(logs.filter((l) => l.events?.some((e) => steps.has(String(e.journey_id)))).map((l) => String(l.construct)));
  out.delete(sc.base ?? "");
  for (let was = -1; was !== out.size; ) {
    was = out.size;
    for (const l of logs) if (l.construct !== sc.base && l.pieces?.some((p) => p.state?.kind === "docked" && out.has(String(p.state.to)))) out.add(String(l.construct));
  }
  return [...out].sort();
}

/** A worked-out plan as a pack of its flights. `sc` is the plan as changed, `answers` the kernel's for each step and way
 * home (asked with `days`), `figures` what was changed, `plan` the plan before that where it is one of your own. The reason in words when there is nothing to fly. */
export function flyScenario(source: PackDoc, sc: Scenario, answers: readonly FleetPlan[], figures: Record<string, number>, plan?: Scenario): PackDoc | { why: string } {
  if (!canFly(sc)) return { why: "This plan does not say where its ships go, so it cannot be flown on the map." };
  const steps = [...sc.steps, ...(sc.home ?? [])];
  const stuck = steps.findIndex((_, i) => answers[i]?.why);
  if (stuck >= 0) return { why: `${steps[stuck]!.name}: ${answers[stuck]!.why}` };
  const other = otherOf(source);
  // A pack with no flights of its own (yours): this one stands by itself, so it carries what its readers ask of a pack.
  const alone = !heldFiles(source);
  const calendar = (other?.calendar as Calendar | undefined) ?? (alone ? PLAN_CALENDAR : undefined);
  if (!calendar) return { why: "The plan's pack gives no calendar, so its launch days cannot be written." };
  const baseLog = sc.base ? heldFiles(source)?.(`logs/${sc.base}.json`) : null;
  const base = sc.base ? { id: sc.base, name: isObj(baseLog) ? String(baseLog.name) : "the base" } : null;

  const w = new Writing(sc);
  sc.steps.forEach((s, i) => w.out(s, answers[i]!, base));
  (sc.home ?? []).forEach((s, i) => w.home(s, answers[sc.steps.length + i]!, base));
  if (!w.launches.length) return { why: "Nobody goes in this plan, so there is nothing to fly." };

  const day = (s: number) => {
    const d = dateOf(calendar, s);
    return `${d.year} ${(d.month ?? "").slice(0, 3)} ${String(d.mday ?? d.day).padStart(2)}`;
  };
  const files: Record<string, unknown> = {
    "logs/index.json": { about: "One row per flight log in this folder.", logs: w.crafts.map((c) => ({ construct: c.id, path: `${c.id}.json`, name: c.name, gcat: c.gcat, from_s: c.pieces[0]!.from_s, to_s: null })) },
    "crews.json": { about: "Seats, not people.", people: w.people, aboard: w.aboard },
    "craft-designs.json": { about: "Which model each craft is drawn as.", by_jcat: Object.fromEntries(w.crafts.flatMap((c) => (c.craft ? [[c.gcat, c.craft]] : []))) },
    "catalogue.json": {
      launch_columns: ["tag", "date_utc", "vehicle", "site", "dest", "purpose", "step", "construct"],
      launches: [...w.launches].sort((a, b) => a.at_s - b.at_s).map((l, i) => [`PLAN ${i + 1}`, day(l.at_s), l.vehicle, l.pad, l.craft.name, l.purpose, l.step, l.craft.id]),
      departed: w.crafts.map((c) => ({ jcat: c.gcat, name: c.name, launched: day(c.pieces[0]!.from_s), owner: "Your plan" })),
    },
  };
  for (const c of w.crafts) files[`logs/${c.id}.json`] = c.log();
  const flies: Flies = { pack: source.id, scenario: sc.id, name: sc.name, figures: { ...figures }, leaves_out: flownBy(source, sc), ...(plan ? { plan: planText(plan) } : {}) };
  return {
    format: PACK_FORMAT, id: flownId(source.id, sc.id), version: "0.1.0", kind: ["universe"], ...(alone ? {} : { requires: [{ id: source.id, range: `^${source.version}` }] }), licence: source.licence,
    provides: {
      other: {
        about: { label: `${sc.name}: your plan`, title: `${sc.name}: your plan`, text: `${n(w.launches.length)} launches, worked out from your figures on Mission scenarios and flown on the map${alone ? "" : " in place of the pack's own"}. Take it off there, or remove this pack.` },
        flies, ...(alone ? { calendar, dates: { count_from: "present" }, crews: "crews.json" } : {}), files: { craft_designs: "craft-designs.json", ...(alone ? { catalogue: "catalogue.json", logs: "logs/", crews: "crews.json" } : {}) }, [CONTENTS]: files,
      },
    },
  } as unknown as PackDoc;
}

/** The two as one, kept while both are the same objects: packs in the stack never change under their own objects. */
const merged = new WeakMap<object, WeakMap<object, unknown>>();

function merge(source: Obj, plan: Obj): unknown {
  const kept = merged.get(source)?.get(plan);
  if (kept) return kept;
  const f = fliesOf(plan)!;
  const out = new Set(f.leaves_out);
  const [so, po] = [otherOf(source)!, otherOf(plan)!];
  const [a, b] = [so[CONTENTS] as Obj, po[CONTENTS] as Obj];
  const list = (doc: unknown, k: string): Obj[] => (isObj(doc) && Array.isArray(doc[k]) ? (doc[k] as Obj[]) : []);
  const crewsFile = typeof so.crews === "string" ? so.crews : "crews.json";
  const [ca, cb] = [a[crewsFile], b["crews.json"]];
  const gone = new Set(list(ca, "aboard").filter((x) => out.has(String(x.on))).map((x) => x.person));
  const files: Obj = {
    ...a, ...Object.fromEntries(Object.entries(b).filter(([k]) => k.startsWith("logs/"))),
    "logs/index.json": { ...(a["logs/index.json"] as Obj), logs: [...list(a["logs/index.json"], "logs").filter((r) => !out.has(String(r.construct))), ...list(b["logs/index.json"], "logs")] },
    [crewsFile]: { ...(ca as Obj), people: [...list(ca, "people").filter((x) => !gone.has(x.id)), ...list(cb, "people")], aboard: [...list(ca, "aboard").filter((x) => !gone.has(x.person)), ...list(cb, "aboard")] },
  };
  const cat = a["catalogue.json"];
  const drawn = a["craft-designs.json"];
  if (isObj(cat)) files["catalogue.json"] = { ...cat, departed: [...list(cat, "departed"), ...list(b["catalogue.json"], "departed")] };
  if (isObj(drawn)) files["craft-designs.json"] = { ...drawn, by_jcat: { ...(drawn.by_jcat as Obj), ...((b["craft-designs.json"] as Obj).by_jcat as Obj) } };
  const one = { ...source, provides: { ...(source.provides as Obj), other: { ...so, [CONTENTS]: files } } };
  if (!merged.has(source)) merged.set(source, new WeakMap());
  merged.get(source)!.set(plan, one);
  return one;
}

/** The stack as its flights should be read: a pack whose plan is flown has those flights in place of its own. */
export function withFlown(packs: readonly unknown[]): readonly unknown[] {
  const plans = packs.filter((p) => fliesOf(p)) as Obj[];
  if (!plans.length) return packs;
  let out = packs.filter((p) => !fliesOf(p));
  for (const plan of plans) {
    const own = typeof otherOf(plan)!.crews === "string";
    // A plan of your own stands in for nobody's flights. Readers take one pack's flights, so they join the top pack that
    // has some, and are a pack like any other where none has.
    const host = own ? [...out].reverse().find((p) => heldFiles(p) && typeof otherOf(p)?.crews === "string" && (otherOf(p)!.dates as Obj | undefined)?.count_from === "present") : out.find((p) => isObj(p) && p.id === fliesOf(plan)!.pack && heldFiles(p));
    if (host) out = out.map((p) => (p === host ? merge(p as Obj, plan) : p));
    else if (own) out = [...out, plan];
  }
  return out;
}

