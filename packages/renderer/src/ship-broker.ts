// The ship broker (CM16 part 1, Alex 29 Nov 2026 02:04 to 02:26): "Build it for me" asks for a plain sentence ("a ship that
// carries this from here to there and back, with this year's parts") and three plain choices, and draws up a ship
// from palette parts. Nothing here is physics of its own: the course's push comes from the kernel's route planner,
// and everything else from the kernel's `ship_sums` of the drawn recipe (SS1): each part's mass (cited masses, the
// thin-wall block, the kind rows, the truss rule), the room the crew and cargo need, the propellant for the legs by
// the relativistic rocket law worked backwards, its tank room, and each engine's thrust-to-weight. The broker's own choices (how hard she pushes at the
// start, how long a tank may be) are pack data, said in words and in the fudge register. It never refuses: when the
// sums run away it says why and offers ways out.
import { readRow, sayNumber, type MatterReader, type NavShip, type NavSystem, type BrokerRules, type Part, type PartsPalette, type Prefer, type ShipSums, type ViewSession } from "../../ui-contract/src/index.ts";
import { isRoom } from "./room-pieces.ts";
import type { BuildRecipe, BuiltPart } from "./ship-build.ts";

/** The year parts are drawn from until someone says another. */
export const PARTS_YEAR = 2026;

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

/** A drive the broker can fit: a flown engine with its thrust, exhaust speed and mass known, burning a mix the sheet
 * can store in tanks (YD17a: its reactant mix is stored apart, every reactant with a density). */
export interface BrokerDrive {
  part: Part;
  fuel: string;
  thrust_n: number;
  exhaust_m_s: number;
  dry_t: number;
  year: number;
}

/** Mixes the sheet can store in tanks, by mix id (the fuel ids ships and builds name), with the row each store holds. */
export type FuelRecipes = Readonly<Record<string, readonly string[]>>;

/** Every drive the broker can fit, best first: the highest exhaust speed (least propellant), then the most thrust. */
export function brokerDrives(palette: PartsPalette, fuels: FuelRecipes): BrokerDrive[] {
  const out: BrokerDrive[] = [];
  for (const p of palette.parts) {
    const f = p.figures;
    if (p.kind !== "engine" || p.advance || p.year === undefined || !f.thrust_n?.v || !f.exhaust_km_s?.v || !f.dry_t?.v || !p.mix) continue;
    const fuel = fuels[p.mix] ? p.mix : undefined;
    if (!fuel || p.carries?.length) continue;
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

const byId = (palette: PartsPalette, id: string) => palette.parts.find((p) => p.id === id);
/** The generic part of a kind (no year, no advance, no hull shape of its own, not a room of a base), smallest first. */
const generic = (palette: PartsPalette, kind: Part["kind"]) => palette.parts.filter((p) => p.kind === kind && p.year === undefined && !p.advance && !p.shape.solids && !isRoom(p.shape)).sort((a, b) => a.shape.radius_m - b.shape.radius_m);

/** The smallest of a kind's generic sizes that holds the room within the fineness, else the largest. */
function sizeFor(palette: PartsPalette, kind: Part["kind"], m3: number, fineness: number, atLeast_m = 0): Part | undefined {
  const every = generic(palette, kind);
  const wide = every.filter((p) => p.shape.radius_m >= atLeast_m);
  const all = wide.length ? wide : every;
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
  // Two engines side by side need a stern wide enough to stand on, or they hang clear of a slim tank.
  const apart = size.engines === 2 ? 1.1 * drive.part.shape.radius_m : 0;
  const tank = sizeFor(palette, "tank", size.tank_m3, rules.tank_fineness, apart);
  if (tank && size.tank_m3 > 0) {
    const r = tank.shape.radius_m;
    const longest = rules.tank_fineness * 2 * r;
    const total = size.tank_m3 / (Math.PI * r * r);
    const n = Math.max(1, Math.ceil(total / longest));
    for (let i = 0; i < n; i++) add({ key: `tank${i + 1}`, part: tank.id, length_m: round(total / n), radius_m: r, fuel: drive.fuel });
  }
  // Engines: one on the axis behind, the rest round the last tank's stern. Two stand side by side, so that they push
  // through the middle.
  const carrier = parts.filter((b) => b.part === tank?.id).at(-1)?.key;
  if (size.engines === 2 && carrier) {
    const ring_m = round(Math.max(apart, 0.4 * tank!.shape.radius_m));
    for (const [i, clock_deg] of [90, 270].entries()) parts.push({ key: `engine${i + 1}`, part: drive.part.id, on: carrier, place: "behind", ring_m, clock_deg, sym: "engines" });
  } else add({ key: "engine1", part: drive.part.id });
  for (let i = 1; size.engines !== 2 && i < size.engines && carrier; i++) parts.push({ key: `engine${i + 1}`, part: drive.part.id, on: carrier, place: "hull", along: 0, clock_deg: round((360 * (i - 1)) / (size.engines - 1), 2), sym: "engines" });
  if (size.engines > 1 && !carrier) notes.push(`${size.engines} engines wanted, but with no tank to carry them only one is drawn.`);
  return {
    recipe: { format: "sse.build/1", name: job.name, parts, fuels: [drive.fuel], ...(job.crew > 0 ? { crew: job.crew } : {}), ...(job.cargo_t > 0 ? { cargo_t: job.cargo_t } : {}) },
    notes,
  };
}

/** The sheet's reactant mixes that tanks can hold (YD17a): stored apart, no antimatter, every reactant a substance
 * with a liquid density or a mixture with a density, as the kernel's ship sums size tanks. Each with the rows its
 * stores hold. */
export async function readFuelRecipes(k: MatterReader): Promise<Record<string, string[]>> {
  const l = await k.readMatter({ table: "mixes" });
  const ids = l.ok ? (((l.value as unknown as { mixes?: string[] }).mixes ?? []) as string[]) : [];
  const out: Record<string, string[]> = {};
  const dense = async (id: string): Promise<boolean> => {
    const s = await readRow<{ phases?: { density_liquid?: { v?: number } } }>(k, "substances", id);
    if (s) return (s.row.phases?.density_liquid?.v ?? 0) > 0;
    const m = await readRow<{ density?: { v?: number } }>(k, "mixtures", id);
    return (m?.row.density?.v ?? 0) > 0;
  };
  for (const id of ids) {
    const m = await readRow<{ stored?: string; reactants?: { of: string; kept_as?: string }[] }>(k, "mixes", id);
    if (m?.row.stored !== "apart" || !m.row.reactants?.length) continue;
    const rows = m.row.reactants.map((t) => t.kept_as ?? t.of);
    if (rows.some((r) => r.startsWith("anti:"))) continue;
    let ok = true;
    for (const r of rows) if (!(await dense(r))) ok = false;
    if (ok) out[id] = rows;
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
  /** The kernel's `ship_sums` of a recipe, with the legs to carry propellant for and one engine's thrust. */
  sums(r: BuildRecipe, legs: readonly BrokerLeg[], refuel: boolean, reserve: number, engine_n: number): Promise<ShipSums>;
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

/** The broker's doors on a session: the kernel's route planner round `nav`'s star and its `ship_sums` in the job's year.
 * `push_m_s` gives every leg that push instead of asking the planner (a job said as a delta-v, not as two worlds), with
 * nothing kept back beyond it. */
export function brokerDoors(session: Pick<ViewSession, "planRoute" | "shipSums">, o: { year: number; nav?: NavSystem | null; placeName?: (address: string) => string; push_m_s?: number }): BrokerDoors {
  const named = o.placeName ?? ((a: string) => a);
  return {
    async route(from, to, ship, prefer) {
      if (o.push_m_s !== undefined) return { ok: true, course: { from, to, dv_m_s: o.push_m_s, days: 0, label: "as asked" }, reserve: 0 };
      if (!o.nav) return { ok: false, why: "There is no system on the chart to plot a course in." };
      const r = await session.planRoute({ nav: o.nav, ship, from, to, prefer, window_days: 365 });
      if (!r.ok) return { ok: false, why: r.message };
      const c = r.plan.candidates[r.plan.recommended ?? 0];
      if (!c) return { ok: false, why: r.plan.refused[0]?.why ?? `The planner found no course from ${named(from)} to ${named(to)}.` };
      const reserve = (r.plan.ship as { reserve?: number }).reserve;
      if (typeof reserve !== "number") return { ok: false, why: "The planner did not say how much push it keeps back." };
      return { ok: true, course: { from, to, dv_m_s: c.dv_m_s, days: c.days, label: c.label }, reserve };
    },
    async sums(build, legs, refuel, reserve, engine_n) {
      const a = await session.shipSums({ build, year: o.year, legs: [...legs], refuel, reserve, engine_n });
      if (!a.ok) throw new Error(a.message);
      return a.sums;
    },
  };
}

/** Draw a ship up for the job: the year's best drive, the planner's pushes for each leg, then size the tanks and
 * engines by the kernel's sums of the drawn recipe until its masses stop moving. `dress` adds what the broker does not
 * draw (a crew wheel, radiators) to every recipe before it is summed, so the tanks and engines are sized to carry it. */
export async function drawUp(job: BrokerJob, palette: PartsPalette, rules: BrokerRules, drives: readonly BrokerDrive[], doors: BrokerDoors, dress: (r: BuildRecipe) => BuildRecipe = (r) => r): Promise<BrokerResult> {
  const drive = driveFor(drives, job.year);
  if (!drive) {
    const first = drives.length ? Math.min(...drives.map((d) => d.year)) : null;
    return { ok: false, why: first !== null ? `No engine flown by ${job.year} has its thrust, exhaust speed, mass and fuel all known yet; the first is from ${first}.` : "No engine on the palette has its thrust, exhaust speed, mass and fuel all known yet.", outs: first !== null ? [{ id: "later", label: `Use ${first} parts`, job: { ...job, year: first } }] : [] };
  }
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
  const ask = (r: BuildRecipe) => doors.sums(r, legs, job.refuel, out.reserve, drive.thrust_n);
  // The room the crew and cargo need is the kernel's, from the recipe's crew and cargo by the base-ships rules.
  const draw = (z: BrokerSize) => {
    const d = brokerRecipe(job, drive, z, palette, rules);
    return { ...d, recipe: dress(d.recipe) };
  };
  let size: BrokerSize = { tank_m3: 0, engines: 1, crew_m3: 0, cargo_m3: 0 };
  let drawn = draw(size);
  let sums = await ask(drawn.recipe);
  size = { ...size, crew_m3: sums.needs.crew_m3, cargo_m3: sums.needs.cargo_m3 };
  drawn = draw(size);
  sums = await ask(drawn.recipe);
  const short = () => `With ${drive.part.name.replace(/ engine$/, "")} engines the tanks and their walls grow faster than the push they buy: past ${rules.runaway_ratio} times her own mass in propellant, she would never be finished.`;
  for (let i = 0; i < 24; i++) {
    const l = sums.legs!;
    const dry = sums.totals?.dry_t ?? 0;
    if (l.tank_t === null || !(l.tank_t <= rules.runaway_ratio * (dry + job.cargo_t))) return { ok: false, why: short(), outs: waysOut(job, drives) };
    if (l.tank_m3 === null) return { ok: false, why: `The data sheet cannot size a tank of ${drive.fuel} yet.`, outs: [] };
    const engines = Math.max(1, Math.ceil(g / (l.twr_each ?? Infinity)));
    const next: BrokerSize = { ...size, tank_m3: l.tank_m3, engines };
    const fit = enginesThatFit(palette, next.tank_m3, rules, drive);
    if (next.engines > fit) {
      return { ok: false, why: `She would need ${next.engines} ${drive.part.name.replace(/ engine$/, "")} engines to push ${tonnes(l.start_t ?? 0)} at ${g} g, and only ${fit} fit round her stern.`, outs: waysOut(job, drives) };
    }
    const settled = Math.abs(next.tank_m3 - size.tank_m3) <= 0.002 * Math.max(next.tank_m3, 1) && next.engines === size.engines;
    size = next;
    drawn = draw(size);
    sums = await ask(drawn.recipe);
    if (settled) break;
  }
  const l = sums.legs!;
  const dry = sums.totals?.dry_t ?? 0;
  if (l.tank_t === null) return { ok: false, why: short(), outs: waysOut(job, drives) };
  const notes = [...drawn.notes];
  const unmassed = sums.totals?.unmassed ?? [];
  if (unmassed.length) notes.push(`No mass yet for ${unmassed.join(", ")}, so she weighs more than this says.`);
  if (!job.reuse) notes.push("A one-trip ship would drop her empty tanks on the way; staging is not built yet, so she is drawn as one piece.");
  return { ok: true, recipe: drawn.recipe, notes, courses, drive, size, propellant_t: l.tank_t, dry_t: dry, start_t: l.start_t ?? dry + l.tank_t };
}

/** Engines that fit behind her: one on the axis and a ring round it, touching, at the radius of the last tank plus an
 * engine's (geometry: the ring's circumference over an engine's width). */
export function enginesThatFit(palette: PartsPalette, tank_m3: number, rules: BrokerRules, drive: BrokerDrive): number {
  const tank = sizeFor(palette, "tank", tank_m3, rules.tank_fineness);
  const re = drive.part.shape.radius_m;
  return tank ? 1 + Math.floor((Math.PI * (tank.shape.radius_m + re)) / re) : 1;
}

const tonnes = (x: number) => `${sayNumber(x, 0, { decimals: x >= 100 ? 0 : 1 })} t`;

const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
