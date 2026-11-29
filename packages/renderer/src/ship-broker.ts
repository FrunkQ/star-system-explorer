// The ship broker (CM16 part 1, Alex 29 Nov 2026 02:04 to 02:26): "Build it for me" asks for a plain sentence ("a ship that
// carries this from here to there and back, with this year's parts") and three plain choices, and draws up a ship
// from palette parts. Nothing here is physics of its own: the course's push comes from the kernel's route planner,
// each part's mass from the builder's ledger (cited masses, the thin-wall block, the kind rows, the truss rule), and
// the propellant from the rocket equation over those numbers. The broker's own choices (how hard she pushes at the
// start, how long a tank may be) are pack data, said in words and in the fudge register. It never refuses: when the
// sums run away it says why and offers ways out.
import { constant, readRow, type MatterReader, type NavShip, type BrokerRules, type Part, type PartsPalette, type Prefer } from "../../ui-contract/src/index.ts";
import { fuelDensity, type BuildRecipe, type BuiltPart } from "./ship-build.ts";
import type { Propellants } from "./ship.ts";
import type { DesignRules } from "./ship-design.ts";

/** The broker's job, from the sentence and the three choices. */
export interface BrokerJob {
  name: string;
  /** What she carries, in the GM's words ("ice", "people"), and how much. */
  what: string;
  cargo_t: number;
  crew: number;
  /** Body addresses: she leaves from the parking orbit of one and arrives at the other's. */
  from: string;
  to: string;
  back: boolean;
  /** Which way the cargo rides: out, back, or both ways. */
  loaded: "out" | "back" | "both";
  /** Flown again (true) or a one-trip ship. */
  reuse: boolean;
  /** Refuels at the far end, so her tanks hold the longer leg's, not both. */
  refuel: boolean;
  pace: "fast" | "cheap";
  year: number;
}

/** A drive the broker can fit: a flown engine with its thrust, exhaust speed and mass known, and a fuel the sheet
 * can store (its propellants match one of the sheet's fuel mixtures). */
export interface BrokerDrive {
  part: Part;
  fuel: string;
  thrust_n: number;
  exhaust_m_s: number;
  dry_t: number;
  year: number;
}

/** Fuels the sheet can store, by base-nav fuel id, with the substances each is mixed from. */
export type FuelRecipes = Readonly<Record<string, readonly string[]>>;

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Every drive the broker can fit, best first: the highest exhaust speed (least propellant), then the most thrust. */
export function brokerDrives(palette: PartsPalette, fuels: FuelRecipes): BrokerDrive[] {
  const out: BrokerDrive[] = [];
  for (const p of palette.parts) {
    const f = p.figures;
    if (p.kind !== "engine" || p.advance || p.year === undefined || !f.thrust_n?.v || !f.exhaust_km_s?.v || !f.dry_t?.v || !p.fuels?.length) continue;
    const fuel = Object.entries(fuels).find(([, subs]) => same(subs, p.fuels!))?.[0];
    if (!fuel) continue;
    out.push({ part: p, fuel, thrust_n: f.thrust_n.v, exhaust_m_s: f.exhaust_km_s.v * 1e3, dry_t: f.dry_t.v, year: p.year });
  }
  return out.sort((a, b) => b.exhaust_m_s - a.exhaust_m_s || b.thrust_n - a.thrust_n || a.part.id.localeCompare(b.part.id));
}

/** The best drive flown by the year, or none. */
export function driveFor(drives: readonly BrokerDrive[], year: number): BrokerDrive | null {
  return drives.find((d) => d.year <= year) ?? null;
}

/** The first year after this one with a better drive than this year's best, if any (a way out: "later parts"). */
export function betterDriveYear(drives: readonly BrokerDrive[], year: number): number | null {
  const now = driveFor(drives, year);
  const later = drives.filter((d) => d.year > year && (!now || d.exhaust_m_s > now.exhaust_m_s));
  return later.length ? Math.min(...later.map((d) => d.year)) : null;
}

/** One leg: the push it needs and the cargo aboard while it is flown. */
export interface BrokerLeg {
  dv_m_s: number;
  cargo_t: number;
}

/** Propellant for the legs flown in order, by the rocket equation worked backwards from the end: each leg starts
 * heavier by e^(Δv/v_e). With `refuel`, each leg is filled at its own start, so the tanks hold the most any one leg
 * needs. `reserve` is the share of the push kept back (base-nav's, as the route planner reads it). */
export function legsPropellant(dry_t: number, exhaust_m_s: number, legs: readonly BrokerLeg[], refuel: boolean, reserve: number): { tank_t: number; per_leg_t: number[] } {
  const grow = (dv: number) => Math.exp(dv / (exhaust_m_s * Math.max(1e-9, 1 - reserve)));
  if (refuel) {
    const per = legs.map((l) => (dry_t + l.cargo_t) * (grow(l.dv_m_s) - 1));
    return { tank_t: Math.max(0, ...per), per_leg_t: per };
  }
  const per: number[] = [];
  let after = dry_t + (legs.at(-1)?.cargo_t ?? 0);
  for (let i = legs.length - 1; i >= 0; i--) {
    const l = legs[i]!;
    const start = after * grow(l.dv_m_s);
    per.unshift(start - after);
    // Before this leg the cargo of the leg before it was aboard instead.
    after = start - l.cargo_t + (legs[i - 1]?.cargo_t ?? l.cargo_t);
  }
  return { tank_t: per.reduce((a, x) => a + x, 0), per_leg_t: per };
}

/** The legs of a job, from the course pushes the planner gave for out and back. */
export function jobLegs(job: BrokerJob, out_dv: number, back_dv: number | null): BrokerLeg[] {
  const legs: BrokerLeg[] = [{ dv_m_s: out_dv, cargo_t: job.loaded === "back" ? 0 : job.cargo_t }];
  if (job.back && back_dv !== null) legs.push({ dv_m_s: back_dv, cargo_t: job.loaded === "out" ? 0 : job.cargo_t });
  return legs;
}

/** What the broker sizes: propellant room, engines, crew room and cargo room. */
export interface BrokerSize {
  tank_m3: number;
  engines: number;
  crew_m3: number;
  cargo_m3: number;
}

/** Room the job needs aboard, by the base-ships rules the plan budgets read (crew room per person, cargo stowage). */
export function jobRoom(job: BrokerJob, rules: DesignRules): { crew_m3: number; cargo_m3: number } {
  const crew_m3 = job.crew > 0 ? (job.crew * rules.crew.habitable_m3_per_person) / rules.crew.net_to_gross : 0;
  const cargo_m3 = job.cargo_t > 0 ? (job.cargo_t * 1e3) / rules.cargo.stowage_kg_m3 : 0;
  return { crew_m3, cargo_m3 };
}

/** Engines enough for the pace's push at the start, full and loaded. */
export function enginesFor(drive: BrokerDrive, start_t: number, g: number): number {
  return Math.max(1, Math.ceil((g * start_t * 1e3 * constant("g0")) / drive.thrust_n));
}

const byId = (palette: PartsPalette, id: string) => palette.parts.find((p) => p.id === id);
/** The generic part of a kind (no year, no advance), smallest first. */
const generic = (palette: PartsPalette, kind: Part["kind"]) => palette.parts.filter((p) => p.kind === kind && p.year === undefined && !p.advance).sort((a, b) => a.shape.radius_m - b.shape.radius_m);

/** The smallest of a kind's generic sizes that holds the room within the fineness, else the largest. */
function sizeFor(palette: PartsPalette, kind: Part["kind"], m3: number, fineness: number): Part | undefined {
  const all = generic(palette, kind);
  return all.find((p) => m3 / (Math.PI * p.shape.radius_m ** 2) <= fineness * 2 * p.shape.radius_m) ?? all.at(-1);
}

/** Draw the ship up as palette parts, nose first: a docking port, the crew's room, a spine with the cargo pods in
 * rings of four, the tanks in a line, and the engines behind (one on the axis, the rest round the last tank's stern).
 * Fit-out (shields, legs, dishes, power) is the GM's, on the builder, and the words say so. */
export function brokerRecipe(job: BrokerJob, drive: BrokerDrive, size: BrokerSize, palette: PartsPalette, rules: BrokerRules): { recipe: BuildRecipe; notes: string[] } {
  const notes: string[] = [];
  const parts: BuiltPart[] = [];
  let last: string | undefined;
  const add = (b: Omit<BuiltPart, "on" | "place">, place: "front" | "behind" = "behind") => {
    parts.push({ ...b, ...(last ? { on: last, place } : {}) });
    last = b.key;
  };
  const port = byId(palette, "docking-port");
  // The crew's room: a capsule when it holds them, else a habitat can stretched to the room.
  if (size.crew_m3 > 0) {
    const cap = byId(palette, "crew-capsule");
    if (cap && (cap.figures.volume_m3?.v ?? 0) >= size.crew_m3) add({ key: "crew", part: cap.id });
    else {
      const hab = sizeFor(palette, "habitat", size.crew_m3, rules.tank_fineness);
      if (hab) add({ key: "crew", part: hab.id, length_m: round(size.crew_m3 / (Math.PI * hab.shape.radius_m ** 2)), radius_m: hab.shape.radius_m });
    }
  }
  if (port) {
    if (last) parts.push({ key: "port", part: port.id, on: last, place: "front" });
    else add({ key: "port", part: port.id });
  }
  // Cargo: pods of one standard size in rings of four round a spine as long as the rings need.
  if (size.cargo_m3 > 0) {
    const pods = generic(palette, "pod");
    const pod = [...pods].reverse().find((p) => (p.figures.volume_m3?.v ?? Infinity) <= size.cargo_m3) ?? pods[0];
    const spine = byId(palette, "truss");
    const v = pod?.figures.volume_m3?.v ?? 0;
    if (pod && spine && v > 0) {
      const n = Math.ceil(size.cargo_m3 / v);
      const rings = Math.ceil(n / 4);
      const ringL = pod.shape.length_m * 1.1;
      add({ key: "spine", part: spine.id, length_m: round(rings * ringL), radius_m: round(pod.shape.radius_m * 0.8) });
      let k = 0;
      for (let r = 0; r < rings; r++)
        for (let c = 0; c < 4 && k < n; c++, k++) parts.push({ key: `pod${r}-${c}`, part: pod.id, on: "spine", place: "hull", clock_deg: 45 + 90 * c, along: round((r + 0.5) / rings, 4), sym: `pods${r}` });
      if (n > 64) notes.push(`${n} cargo pods: a hold this size is drawn pod by pod, so the picture is a long one.`);
    } else notes.push("No cargo pod or spine on the palette, so the cargo has no room drawn.");
  }
  // Tanks in a line, each no longer than the fineness allows.
  const tank = sizeFor(palette, "tank", size.tank_m3, rules.tank_fineness);
  if (tank && size.tank_m3 > 0) {
    const r = tank.shape.radius_m;
    const longest = rules.tank_fineness * 2 * r;
    const total = size.tank_m3 / (Math.PI * r * r);
    const n = Math.max(1, Math.ceil(total / longest));
    for (let i = 0; i < n; i++) add({ key: `tank${i + 1}`, part: tank.id, length_m: round(total / n), radius_m: r, fuel: drive.fuel });
  }
  // Engines: one on the axis behind, the rest round the last tank's stern.
  add({ key: "engine1", part: drive.part.id });
  const carrier = parts.filter((b) => b.part === tank?.id).at(-1)?.key;
  for (let i = 1; i < size.engines && carrier; i++) parts.push({ key: `engine${i + 1}`, part: drive.part.id, on: carrier, place: "hull", along: 0, clock_deg: round((360 * (i - 1)) / (size.engines - 1), 2), sym: "engines" });
  if (size.engines > 1 && !carrier) notes.push(`${size.engines} engines wanted, but with no tank to carry them only one is drawn.`);
  return {
    recipe: { format: "sse.build/1", name: job.name, parts, fuels: [drive.fuel], ...(job.crew > 0 ? { crew: job.crew } : {}), ...(job.cargo_t > 0 ? { cargo_t: job.cargo_t } : {}) },
    notes,
  };
}

/** The sheet's fuel mixtures ("fuel-<id>" rows mixed by mass), as the substances each is mixed from. */
export async function readFuelRecipes(k: MatterReader): Promise<Record<string, string[]>> {
  const l = await k.readMatter({ table: "mixtures" });
  const ids = l.ok ? (((l.value as unknown as { mixtures?: string[] }).mixtures ?? []) as string[]) : [];
  const out: Record<string, string[]> = {};
  for (const id of ids.filter((x) => x.startsWith("fuel-"))) {
    const m = await readRow<{ recipe?: Record<string, number>; by?: string }>(k, "mixtures", id);
    if (m?.row.recipe && (!m.row.by || m.row.by === "mass")) out[id.slice(5)] = Object.keys(m.row.recipe);
  }
  return out;
}

/** One course the planner gave for a leg. */
export interface BrokerCourse {
  from: string;
  to: string;
  dv_m_s: number;
  days: number;
  label: string;
}

/** What the broker asks of the screen: the kernel's planner for a leg, and the builder's ledger for a recipe. */
export interface BrokerDoors {
  route(from: string, to: string, ship: NavShip, prefer: Prefer): Promise<{ ok: true; course: BrokerCourse; reserve: number } | { ok: false; why: string }>;
  /** The build's masses as the builder's ledger counts them (tank walls asked of the kernel): dry without cargo. */
  ledger(r: BuildRecipe): Promise<{ dry_t: number; propellant_t: number; unmassed: string[] }>;
}

/** A way out the broker offers when the sums run away: the same job, changed one way, one press. */
export interface BrokerWayOut {
  id: "refuel" | "later" | "cheap" | "lighter";
  label: string;
  job: BrokerJob;
}

export type BrokerResult =
  | { ok: true; recipe: BuildRecipe; notes: string[]; courses: BrokerCourse[]; drive: BrokerDrive; size: BrokerSize; propellant_t: number; dry_t: number; start_t: number }
  | { ok: false; why: string; outs: BrokerWayOut[] };

/** The ways out of a job that cannot be drawn up as asked. */
export function waysOut(job: BrokerJob, drives: readonly BrokerDrive[]): BrokerWayOut[] {
  const outs: BrokerWayOut[] = [];
  if (job.back && !job.refuel) outs.push({ id: "refuel", label: "Refuel at the far end", job: { ...job, refuel: true } });
  const later = betterDriveYear(drives, job.year);
  if (later !== null) outs.push({ id: "later", label: `Use ${later} parts`, job: { ...job, year: later } });
  if (job.pace === "fast") outs.push({ id: "cheap", label: "Take the cheap way", job: { ...job, pace: "cheap" } });
  if (job.cargo_t > 0) outs.push({ id: "lighter", label: "Carry half as much", job: { ...job, cargo_t: Math.round(job.cargo_t / 2) } });
  return outs;
}

/** Draw a ship up for the job: the year's best drive, the planner's pushes for each leg, then size the tanks and
 * engines by the rocket equation until the ledger's masses stop moving. */
export async function drawUp(job: BrokerJob, palette: PartsPalette, design: DesignRules, rules: BrokerRules, drives: readonly BrokerDrive[], store: Propellants, doors: BrokerDoors): Promise<BrokerResult> {
  const drive = driveFor(drives, job.year);
  if (!drive) {
    const first = drives.length ? Math.min(...drives.map((d) => d.year)) : null;
    return { ok: false, why: first !== null ? `No engine flown by ${job.year} has its thrust, exhaust speed, mass and fuel all known yet; the first is from ${first}.` : "No engine on the palette has its thrust, exhaust speed, mass and fuel all known yet.", outs: first !== null ? [{ id: "later", label: `Use ${first} parts`, job: { ...job, year: first } }] : [] };
  }
  const rho = fuelDensity(store, drive.fuel);
  if (rho === undefined) return { ok: false, why: `The data sheet cannot size a tank of ${drive.fuel} yet.`, outs: [] };
  const g = rules.start_g[job.pace];
  const prefer: Prefer = job.pace === "fast" ? "balanced" : "save-fuel";
  // A probe with the drive's own exhaust and push and tanks too big to matter: the planner then lists every course,
  // and the leg's push is the course's, whatever the ship's mass turns out to be.
  const probe: NavShip = { name: job.name, accel_g: g, sustained: false, exhaust_km_s: drive.exhaust_m_s / 1e3, wet_t: 1e6, dry_t: 1, fuels: [drive.fuel] } as NavShip;
  const out = await doors.route(job.from, job.to, probe, prefer);
  if (!out.ok) return { ok: false, why: out.why, outs: [] };
  const back = job.back ? await doors.route(job.to, job.from, probe, prefer) : null;
  if (back && !back.ok) return { ok: false, why: back.why, outs: [] };
  const courses = [out.course, ...(back?.ok ? [back.course] : [])];
  const legs = jobLegs(job, out.course.dv_m_s, back?.ok ? back.course.dv_m_s : null);
  const room = jobRoom(job, design);
  let size: BrokerSize = { tank_m3: 0, engines: 1, ...room };
  let drawn = brokerRecipe(job, drive, size, palette, rules);
  let ledger = await doors.ledger(drawn.recipe);
  for (let i = 0; i < 24; i++) {
    const prop = legsPropellant(ledger.dry_t, drive.exhaust_m_s, legs, job.refuel, out.reserve).tank_t;
    if (!(prop <= rules.runaway_ratio * (ledger.dry_t + job.cargo_t))) {
      return { ok: false, why: `With ${drive.part.name.replace(/ engine$/, "")} engines the tanks and their walls grow faster than the push they buy: past ${rules.runaway_ratio} times her own mass in propellant, she would never be finished.`, outs: waysOut(job, drives) };
    }
    const start = ledger.dry_t + prop + (legs[0]?.cargo_t ?? 0);
    const next: BrokerSize = { ...size, tank_m3: (prop * 1e3) / rho, engines: enginesFor(drive, start, g) };
    const fit = enginesThatFit(palette, next.tank_m3, rules, drive);
    if (next.engines > fit) {
      return { ok: false, why: `She would need ${next.engines} ${drive.part.name.replace(/ engine$/, "")} engines to push ${tonnes(start)} at ${g} g, and only ${fit} fit round her stern.`, outs: waysOut(job, drives) };
    }
    const settled = Math.abs(next.tank_m3 - size.tank_m3) <= 0.002 * Math.max(next.tank_m3, 1) && next.engines === size.engines;
    size = next;
    drawn = brokerRecipe(job, drive, size, palette, rules);
    ledger = await doors.ledger(drawn.recipe);
    if (settled) break;
  }
  const prop = legsPropellant(ledger.dry_t, drive.exhaust_m_s, legs, job.refuel, out.reserve).tank_t;
  const notes = [...drawn.notes];
  if (ledger.unmassed.length) notes.push(`No mass yet for ${ledger.unmassed.join(", ")}, so she weighs more than this says.`);
  if (!job.reuse) notes.push("A one-trip ship would drop her empty tanks on the way; staging is not built yet, so she is drawn as one piece.");
  return { ok: true, recipe: drawn.recipe, notes, courses, drive, size, propellant_t: prop, dry_t: ledger.dry_t, start_t: ledger.dry_t + prop + (legs[0]?.cargo_t ?? 0) };
}

/** Engines that fit behind her: one on the axis and a ring round it, touching, at the radius of the last tank plus an
 * engine's (geometry: the ring's circumference over an engine's width). */
export function enginesThatFit(palette: PartsPalette, tank_m3: number, rules: BrokerRules, drive: BrokerDrive): number {
  const tank = sizeFor(palette, "tank", tank_m3, rules.tank_fineness);
  const re = drive.part.shape.radius_m;
  return tank ? 1 + Math.floor((Math.PI * (tank.shape.radius_m + re)) / re) : 1;
}

const tonnes = (x: number) => `${x >= 100 ? Math.round(x).toLocaleString("en-GB") : Math.round(x * 10) / 10} t`;

const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
