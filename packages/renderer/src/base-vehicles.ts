// The vehicles of a base (GV5; Alex, 31 Dec 2026: "the colony creator needs to sprinkle a correct set of vehicles in
// reasonable places as a base grows"). What a base is for and how many live there say how many of each kind it has; its
// spot and the look it is built in say which; each is parked where it is used, and never on a pad, a road, a room, a dug
// pit or in front of a door. A base with more people has the same vehicles and more, so one that grows keeps every one it
// had where it stands. The rules are pack data (base-ships `base_design.fleet`), and any pack brings vehicles to choose from
// (`base_vehicles`). Pure numbers, metres east and north of the base's middle.
import { constant, type BaseDesignRules, type BasePurpose, type BaseSums, type BaseVehicle, type PartsPalette, type RoomStyle } from "../../ui-contract/src/index.ts";
import { digReach, MINE_ROOM } from "./base-digs.ts";
import { coveredBy, type BasePlan } from "./base-plan.ts";
import { groundReach, spotWords, yardOf, type BaseOrder, type SetDig, type SetPiece } from "./base-maker.ts";
import { WAY_HALF_M } from "./ground-tracks.ts";
import { floorOf } from "./mine-growth.ts";
import type { BuildRecipe, Fleet } from "./ship-build.ts";

/** Weight above which only a vehicle made for it will do, m/s², and cold below which ice is as hard as rock, K (authored; fudge register, GV5-fleet). */
const HEAVY = 14;
const ICE_K = 160;

/** The same throw for the same words, 0 to 1. */
function share(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const partsOf = (palette: PartsPalette) => new Map(palette.parts.map((p) => [p.id, p]));

/** What a base laid out like this has its vehicles by, to keep with its build; null where its look is one nobody has made a vehicle for. */
export function fleetFor(o: BaseOrder, rules: BaseDesignRules, purpose: BasePurpose | undefined, style: RoomStyle | null, s: BaseSums, plan: BasePlan, palette: PartsPalette): Fleet | null {
  return fleetOn(o, rules, style, s, floorOf(plan, partsOf(palette)));
}
/** The same for so many m² of rooms. */
function fleetOn(o: BaseOrder, rules: BaseDesignRules, style: RoomStyle | null, s: BaseSums, floor: number): Fleet | null {
  const f = rules.fleet;
  if (!f || !(floor > 0) || !(o.people > 0)) return null;
  // One look for the whole of it, as readily as each goes with the walls.
  const weights = f.looks.map((l) => (style ? (l.styles[style.id] ?? 0) : l === f.looks[0] ? 1 : 0));
  const all = weights.reduce((a, b) => a + b, 0);
  if (!(all > 0)) return null;
  let throw_ = share(`${o.seed}/look`) * all;
  const look = f.looks[weights.findIndex((w) => (throw_ -= w) < 0)] ?? f.looks[0]!;
  // What it is for has already chosen the jobs, so only the spot's own words are kept.
  const words = spotWords({ ...o, purpose: "", words: [] }, s);
  const t = o.temperature_k;
  if ((o.gravity_m_s2 ?? 0) >= HEAVY) words.add("heavy");
  if (t !== undefined && t < ICE_K) words.add("ice");
  if ((s.outside_pa ?? 0) > 100 && s.outside_pa! < 5000) words.add("thin");
  // What may fly there (fudge register, GV3-words): air enough for blades, air so thick that wings do, air as rare as Mars's, a pull that small rockets beat.
  const [air, pull] = [s.outside_pa ?? 0, o.gravity_m_s2 ?? constant("g0")];
  if (air >= 3e4 && pull < HEAVY) words.add("air");
  if (air >= 1.2e5 && pull < HEAVY) words.add("thick");
  if (air >= 500 && air < 5000 && pull < 4.5) words.add("rare");
  if (pull < 4.5) words.add("light");
  for (const w of ["any", "", "small", "settled"]) words.delete(w);
  const jobs = f.jobs.filter((j) => !j.for || j.for.includes(o.purpose)).map((j) => ({ id: j.id, each: Math.round((10 * j.people_each) / (j.more?.[o.purpose] ?? 1)) / 10, from: j.from, most: j.most, by: j.by as string, ...(j.at ? { at: j.at as string[] } : {}), ...(j.only_there ? { only_there: true } : {}) }));
  return { people_m2: o.people / floor, seed: o.seed, look: look.id, words: [...words].sort(), jobs, ...(f.after_first ? { after_first: f.after_first } : {}) };
}

/** People in a base from which it is a town and no longer an outpost, where nobody says what it is for. */
const TOWN_FROM = 150;
/** What the ground is like where a base stands, as far as it is known. */
export interface FleetSpot {
  temperature_k?: number;
  gravity_m_s2?: number;
  outside_pa?: number;
  wet?: boolean;
}
/**
 * The rules a base has its vehicles by where its build does not carry them: one drawn by hand, a pack's own, or one made
 * before bases had any (WC1). Its people are its crew, else its beds; its look is its walls'. Null for what nobody lives in.
 */
export function fleetOfBuild(r: BuildRecipe, plan: BasePlan | null, rules: BaseDesignRules, palette: PartsPalette, spot: FleetSpot = {}): { fleet: Fleet; people: number } | null {
  if (r.fleet && plan) return { fleet: r.fleet, people: peopleOf(r.fleet, plan, palette) };
  const beds = rules.rooms.find((x) => x.id === "quarters");
  const people = r.crew ?? (plan && beds ? plan.rooms.filter((x) => x.part === beds.part).length * beds.people_each : 0);
  if (!(people > 0) || !rules.fleet) return null;
  const styles = new Map<string, number>();
  for (const x of plan?.rooms ?? []) if (x.style) styles.set(x.style, (styles.get(x.style) ?? 0) + 1);
  const most = [...styles].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
  const purpose = r.drives?.purpose ?? (people >= TOWN_FROM ? "settlement" : "outpost");
  const o: BaseOrder = { name: r.name, purpose, people, seed: Math.floor(1e6 * share(r.name)), ...(spot.temperature_k !== undefined ? { temperature_k: spot.temperature_k } : {}), ...(spot.gravity_m_s2 !== undefined ? { gravity_m_s2: spot.gravity_m_s2 } : {}), wet: !!spot.wet, walkable: false };
  const style = palette.room_styles?.find((x) => x.id === most) ?? null;
  const fleet = fleetOn(o, rules, style, spot as BaseSums, plan ? floorOf(plan, partsOf(palette)) : 1);
  return fleet && { fleet: r.drives?.look ? { ...fleet, look: r.drives.look } : fleet, people };
}

/** The people a plan's rooms are for, by what the base was laid out with. */
export const peopleOf = (fleet: Fleet, plan: BasePlan, palette: PartsPalette): number => fleet.people_m2 * floorOf(plan, partsOf(palette));

/** One vehicle it has: its job, which of them it is, and the design. */
export interface FleetOne {
  id: string;
  job: Fleet["jobs"][number];
  vehicle: BaseVehicle;
}

/**
 * The vehicles a base of so many people has. More people have all of these and more. `set` is what stands there, so that no
 * place among the few a small base has goes to a tanker with no fuel to carry; left out, everything is taken to be there.
 */
export function chooseFleet(fleet: Fleet, people: number, offered: readonly BaseVehicle[], set?: { pieces: readonly { id: string }[]; digs?: readonly { id: string }[] }): FleetOne[] {
  const words = new Set(fleet.words);
  const there = (by: string) => !set || by === "dock" || (by === "pit" ? (set.digs ?? []).some((d) => d.id === "pit") : !PARKS_BY[by] || set.pieces.some((p) => PARKS_BY[by]!.test(p.id)));
  const all = fleet.jobs.filter((j) => !j.only_there || there(j.by)).flatMap((job) => {
    const n = people + 1e-6 < job.from ? 0 : Math.min(job.most, Math.max(1, Math.round(people / job.each)));
    const can = offered.filter((v) => v.jobs.includes(job.id) && (v.needs ?? []).every((w) => words.has(w)));
    if (!can.length) return [];
    return Array.from({ length: n }, (_, k) => {
      // The first of a job is the one made for that ground, where there is one; the rest are thrown for.
      const score = (v: BaseVehicle) => (v.look === fleet.look ? 4 : v.look === "any" ? 3 : v.look === "plain" ? 1 : 0) + (k ? 1.5 : 3) * (v.suits ?? []).filter((w) => words.has(w)).length + 1.5 * share(`${fleet.seed}/${job.id}/${k}/${v.id}`);
      const vehicle = can.map((v) => ({ v, s: score(v) })).sort((a, b) => b.s - a.s || (a.v.id < b.v.id ? -1 : 1))[0]!.v;
      return { id: `vehicle-${job.id}-${k + 1}`, job, vehicle, k };
    });
  });
  // Which come first: something to get about in, then one for what is there to be worked, then each as more people call for it.
  const calls = (v: { job: Fleet["jobs"][number]; k: number }) => (v.k ? Math.max(v.job.from, (v.k + 0.5) * v.job.each) : v.job.only_there ? 1 : v.job.from);
  const ranked = fleet.after_first ? all.map((v, i) => ({ v, i })).sort((a, b) => calls(a.v) - calls(b.v) || a.i - b.i).map((x) => x.v) : all;
  const room = (each: number | undefined) => (each ? Math.round(1 + people / each + 1e-6) : Infinity);
  const left = { land: room(fleet.after_first?.land), afloat: room(fleet.after_first?.afloat) };
  return ranked.filter((v) => left[v.job.by === "dock" ? "afloat" : "land"]-- > 0).map(({ k: _, ...v }) => v);
}
/** The pieces of a base a vehicle is parked by, by their ids. */
const PARKS_BY: Record<string, RegExp> = { pad: /^(pad-\d+|launch)$/, fuel: /^(fuel-\d+$|ware-)/, works: /^works-/ };

/** A vehicle parked: its middle, and which way its nose points, degrees clockwise from north. */
export interface Parked extends FleetOne {
  east_m: number;
  north_m: number;
  faces_deg: number;
}

type P = readonly [number, number];
type Box = { at: P; u: P; half: P };
/** How far a spot is from a box's edge, m; 0 inside it. */
function offBox(b: Box, p: P): number {
  const [x, y] = [p[0] - b.at[0], p[1] - b.at[1]];
  return Math.hypot(Math.max(0, Math.abs(x * b.u[0] + y * b.u[1]) - b.half[0]), Math.max(0, Math.abs(-x * b.u[1] + y * b.u[0]) - b.half[1]));
}
/** Whether two boxes meet, with `gap` between them wanted. */
function meets(a: Box, b: Box, gap: number): boolean {
  for (const w of [a, b])
    for (const u of [w.u, [-w.u[1], w.u[0]] as P]) {
      const reach = (c: Box) => Math.abs(c.half[0] * (c.u[0] * u[0] + c.u[1] * u[1])) + Math.abs(c.half[1] * (-c.u[1] * u[0] + c.u[0] * u[1]));
      if (Math.abs((a.at[0] - b.at[0]) * u[0] + (a.at[1] - b.at[1]) * u[1]) > reach(a) + reach(b) + gap) return false;
    }
  return true;
}
const facing = (deg: number): P => [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];

/** Room left round a parked vehicle, m, how far its row may run, and how far out one is looked for before it is left out. */
const GAP_M = 1.2;
const ROW = 6;
const LOOK_M = 90;
/** How far a door's spot is outside its wall (base-maker.ts), m. */
const DOOR_OUT_M = 3;
/** How far behind its gate one in a garage stands, m. */
const NOSE_IN_M = 0.5;

/**
 * Park a base's vehicles. `flat` says whether a vehicle could stand and drive off at a spot (left out: anywhere); `standing` is
 * what has come to stand there that the base did not put there, with how far each reaches. One with nowhere to go is left out.
 */
export function parkFleet(set: { plan: BasePlan | null; pieces: readonly SetPiece[]; digs?: readonly SetDig[] }, list: readonly FleetOne[], palette: PartsPalette, seed: number, more: { flat?: (east_m: number, north_m: number) => boolean; standing?: readonly { east_m: number; north_m: number; reach_m: number }[] } = {}): Parked[] {
  if (!list.length || (set.plan ? !set.plan.rooms.length : !set.pieces.some((p) => p.id === "base"))) return [];
  const rest = set.pieces.filter((p) => p.id !== "base");
  // One not made of rooms (a slab with its works on it) is parked round as a whole.
  const whole = set.plan ? 0 : groundReach(set.pieces.find((p) => p.id === "base")!.recipe, palette);
  const yard = set.plan ? yardOf(set.plan, [...rest], palette, () => 0) : { doors: [], gates: [], main: undefined, reach: whole };
  const parts = partsOf(palette);
  const root = set.plan?.rooms[0];
  const cell = set.plan?.cell_m ?? 1;
  const reach = new Map(rest.map((p) => [p.id, groundReach(p.recipe, palette)]));
  // What it must keep off: discs, each with how far to stay from it.
  const discs: { at: P; r: number }[] = [
    ...(whole ? [{ at: [0, 0] as P, r: whole + 1.5 }] : []),
    ...(set.plan?.rooms ?? []).filter((r) => parts.has(r.part)).flatMap((r) => coveredBy(r, parts.get(r.part)!).map(([x, y]) => ({ at: [(x + 0.5 - root!.e) * cell, (y + 0.5 - root!.n) * cell] as P, r: 0.72 * cell + 1 }))),
    ...rest.filter((p) => p.id !== "dome").map((p) => ({ at: [p.east_m, p.north_m] as P, r: reach.get(p.id)! + 1.5 })),
    // A mine keeps the ground it will grow into.
    ...(set.digs ?? []).map((d) => ({ at: [d.east_m, d.north_m] as P, r: MINE_ROOM * digReach(d.digs) + 1 })),
    ...(more.standing ?? []).map((x) => ({ at: [x.east_m, x.north_m] as P, r: x.reach_m + 1.5 })),
    // The way out of every door, and a wide one before every garage.
    ...yard.doors.flatMap((d) => [1, 5, ...(d.gate ? [10, 14] : [])].map((m) => ({ at: [d.x + m * Math.sin(d.a), d.y + m * Math.cos(d.a)] as P, r: d.gate ? 3.2 : 1.8 }))),
  ];
  const lanes: { at: P; half: number }[] = [];
  for (const w of set.plan?.ways ?? []) {
    const half = (w.half_m ?? WAY_HALF_M[w.kind]) + 0.8;
    w.points.slice(1).forEach((b, i) => {
      const a = w.points[i]!;
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
      for (let k = 0; k <= n; k++) discs.push({ at: [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], r: half });
      for (let k = 0; k <= 2 * n; k++) lanes.push({ at: [a[0] + ((b[0] - a[0]) * k) / (2 * n), a[1] + ((b[1] - a[1]) * k) / (2 * n)], half: half - 0.8 });
    });
  }
  const dome = rest.find((p) => p.id === "dome");
  const parked: Box[] = [];
  const free = (b: Box) => {
    const long = Math.hypot(...b.half);
    if (dome && Math.abs(Math.hypot(b.at[0] - dome.east_m, b.at[1] - dome.north_m) - reach.get("dome")!) < long + 3) return false;
    return discs.every((d) => Math.hypot(d.at[0] - b.at[0], d.at[1] - b.at[1]) > d.r + long || offBox(b, d.at) > d.r) && parked.every((q) => !meets(b, q, GAP_M)) && (more.flat?.(b.at[0], b.at[1]) ?? true);
  };
  // Where each job's vehicles are parked: a spot at the edge of a thing, the way their noses point and the way their row runs.
  type Bay = { at: P; nose: number; row: P; /** A garage one stands in: half its gate less the room at its side, and how long a thing it holds. */ inside?: { half: number; deep: number } };
  /** Whether one can stand in a garage: only what has come to stand in its gate keeps it out. */
  const holds = (b: Box, front: P) => parked.every((q) => !meets(b, q, GAP_M)) && (more.standing ?? []).every((x) => offBox(b, [x.east_m, x.north_m]) > x.reach_m) && lanes.every((d) => offBox(b, d.at) > Math.min(1, d.half - 0.4)) && (more.flat?.(front[0], front[1]) ?? true);
  const main = yard.main ?? { x: 0, y: -yard.reach, a: Math.PI, gate: false, open: false, half_m: 0, deep_m: 0 };
  const deg = (a: number) => (a * 180) / Math.PI;
  /** Beside a door, nose out, the row running away from it. */
  const beside = (d: { x: number; y: number; a: number }, off: number, side: 1 | -1): Bay => {
    const out: P = [Math.sin(d.a), Math.cos(d.a)];
    const row: P = [side * out[1], -side * out[0]];
    return { at: [d.x + 4.5 * out[0] + off * row[0], d.y + 4.5 * out[1] + off * row[1]], nose: deg(d.a), row };
  };
  /** At a thing's edge on the side its base is, nose along it or toward it. */
  const by = (x: { east_m: number; north_m: number }, r: number, along: boolean): Bay => {
    const l = Math.hypot(x.east_m - main.x, x.north_m - main.y) || 1;
    const to: P = [(x.east_m - main.x) / l, (x.north_m - main.y) / l];
    const nose = deg(Math.atan2(to[0], to[1]));
    return along ? { at: [x.east_m - to[0] * (r + 4), x.north_m - to[1] * (r + 4)], nose: nose + 90, row: [-to[0], -to[1]] } : { at: [x.east_m - to[0] * (r + 8) + 9 * to[1], x.north_m - to[1] * (r + 8) - 9 * to[0]], nose, row: [to[1], -to[0]] };
  };
  const named = (re: RegExp) => rest.filter((p) => re.test(p.id));
  const bays: Record<string, Bay[]> = {
    door: yard.doors.filter((d) => !d.gate).map((d, i) => beside(d, 4.5, i % 2 ? -1 : 1)),
    garage: yard.gates.filter((d) => d.open).map((d) => ({ at: [d.x, d.y] as P, nose: deg(d.a), row: [Math.cos(d.a), -Math.sin(d.a)] as P, inside: { half: d.half_m - 0.3, deep: d.deep_m } })),
    gate: yard.gates.map((d, i) => beside(d, 7, i % 2 ? 1 : -1)),
    pad: named(PARKS_BY.pad!).map((p) => by(p, reach.get(p.id)! + 6, false)),
    fuel: [...named(/^fuel-\d+$/), ...(named(/^fuel-\d+$/).length ? [] : named(/^ware-/))].map((p) => by(p, reach.get(p.id)!, true)),
    pit: (set.digs ?? []).filter((d) => d.id === "pit").map((d) => by(d, MINE_ROOM * digReach(d.digs), false)),
    works: named(PARKS_BY.works!).map((p) => by(p, reach.get(p.id)!, true)),
    out: [0, 1, 2].map((k) => {
      const a = 2 * Math.PI * share(`${seed}/out/${k}`);
      return { at: [Math.sin(a) * (yard.reach + 45), Math.cos(a) * (yard.reach + 45)] as P, nose: 360 * share(`${seed}/out/${k}/nose`), row: [Math.cos(a), -Math.sin(a)] as P };
    }),
  };
  const usual = [...bays.gate!, ...bays.door!, beside(main, 6, 1)];
  const out: Parked[] = [];
  const taken = new Map<Bay, number>();
  for (const one of list) {
    const own = (one.job.at ?? [one.job.by]).flatMap((w) => bays[w] ?? []);
    if (!(bays[one.job.by] ?? []).length && one.job.only_there) continue;
    // Where its work is, and nowhere another already stands while there is such a place free.
    const from = [...(own.length ? own : usual)].map((bay, i) => ({ bay, i })).sort((p, q) => (taken.get(p.bay) ?? 0) - (taken.get(q.bay) ?? 0) || p.i - q.i).map((x) => x.bay);
    const [half_l, half_w] = [one.vehicle.size_m[0] / 2, one.vehicle.size_m[1] / 2];
    let bay = from[0]!;
    let nose = 0;
    let got: P | null = null;
    const box = (at: P): Box => ({ at, u: facing(nose), half: [half_l, half_w] });
    const aim = (b: Bay) => (nose = b.inside ? b.nose : b.nose + 9 * (share(`${seed}/${one.id}/nose`) - 0.5) + (share(`${seed}/${one.id}/back`) < 0.2 ? 180 : 0));
    for (const b of from) {
      aim(b);
      const ahead = facing(b.nose);
      if (b.inside) {
        // Backed right in, nose to the gate: it goes down in front of it.
        const back = DOOR_OUT_M + NOSE_IN_M + half_l;
        const p: P = [b.at[0] - back * ahead[0], b.at[1] - back * ahead[1]];
        if (half_w < b.inside.half && NOSE_IN_M + 2 * half_l < b.inside.deep && !taken.get(b) && holds(box(p), b.at)) got = p;
      } else {
        const at = (i: number, j: number): P => [b.at[0] + b.row[0] * i * (2 * half_w + 2) + ahead[0] * (half_l + j * (2 * half_l + 4)), b.at[1] + b.row[1] * i * (2 * half_w + 2) + ahead[1] * (half_l + j * (2 * half_l + 4))];
        // Nose along a thing, its row steps away from it; else the row runs beside the door.
        rows: for (let j = 0; j < 3; j++) for (let i = 0; i < ROW; i++) if (free(box(at(i, j)))) { got = at(i, j); break rows; }
      }
      if (got) { bay = b; break; }
    }
    if (!got) aim((bay = from.find((b) => !b.inside) ?? beside(main, 6, 1)));
    taken.set(bay, (taken.get(bay) ?? 0) + 1);
    // No room in the row: the nearest ground that will do.
    rings: for (let r = 6; !got && r <= LOOK_M; r += 4)
      for (let q = 0; q < 16; q++) {
        const a = (2 * Math.PI * (q + share(`${seed}/${one.id}/ring`))) / 16;
        const p: P = [bay.at[0] + r * Math.sin(a), bay.at[1] + r * Math.cos(a)];
        if (free(box(p))) { got = p; break rings; }
      }
    if (!got) continue;
    parked.push(box(got));
    out.push({ ...one, east_m: Math.round(got[0] * 10) / 10 + 0, north_m: Math.round(got[1] * 10) / 10 + 0, faces_deg: Math.round((((nose % 360) + 360) % 360) * 10) / 10 });
  }
  return out;
}
