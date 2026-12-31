// Flying a small craft over the drawn ground (GV3): one held up by blades that turn, wings that beat, or jets. What it
// can do comes from the kernel's flow `sse.base.small-flight`: what it lifts here, how hard it pushes level, how fast it
// flies and climbs, from its own design and this world's gravity and air. What is here is the motion between those
// limits, for the hand on the keys: as with driving (drive.ts) it is feel, and only the path it leaves is kept.
import { PICTURE_DRAWN } from "../../ui-contract/src/index.ts";
import type { DriveKeys, DriveReader, DriveState } from "./drive.ts";
import { builtPoint, type BuiltModel, type BuiltStand } from "./ground-built.ts";
import type { PlacedPart } from "./ship-build.ts";

export const FLY_FLOW = "sse.base.small-flight";

/** What a craft's own design says about flying it. */
export interface FlyFigures {
  blade_area: number;
  disc_area: number;
  tip_speed: number;
  /** Mean of the air's speed squared along a blade over that at its tip: a third turning, a sixth beating. */
  sweep_share: number;
  lift_coefficient: number;
  flight_power: number;
  figure_of_merit: number;
  jet_thrust: number;
  exhaust_speed: number;
  drag_area: number;
  steady_speed: number;
  /** The energy its blades set out with, J, and what its jets have to burn, kg. */
  store_j: number;
  fuel_kg: number;
  load_kg: number;
}

const sum = (placed: readonly PlacedPart[], k: string): number => placed.reduce((a, q) => a + ((q.part as { figures?: Record<string, { v: number }> }).figures?.[k]?.v ?? 0), 0);
const first = (placed: readonly PlacedPart[], k: string): number | undefined => placed.map((q) => (q.part as { figures?: Record<string, { v: number }> }).figures?.[k]?.v).find((v) => v !== undefined);

/** A design's flying figures, or null where nothing of it flies. */
export function flyFigures(placed: readonly PlacedPart[]): FlyFigures | null {
  const [blade_area, jet_thrust] = [sum(placed, "blade_m2"), sum(placed, "jet_n")];
  if (!(blade_area > 0) && !(jet_thrust > 0)) return null;
  return {
    blade_area,
    disc_area: sum(placed, "disc_m2"),
    tip_speed: first(placed, "tip_m_s") ?? 0,
    sweep_share: first(placed, "sweep_share") ?? 1 / 3,
    lift_coefficient: first(placed, "lift_coef") ?? 0,
    flight_power: sum(placed, "fly_w"),
    figure_of_merit: first(placed, "merit") ?? 0.7,
    jet_thrust,
    exhaust_speed: first(placed, "exhaust_m_s") ?? 0,
    drag_area: Math.max(0.05, sum(placed, "drag_m2")),
    steady_speed: first(placed, "steady_m_s") ?? 20,
    store_j: first(placed, "store_j") ?? Infinity,
    fuel_kg: 1000 * sum(placed, "burn_t"),
    load_kg: 1000 * sum(placed, "load_t"),
  };
}

/** What it can do here: the flow's answers. */
export interface FlyLimits {
  weight: number;
  most_lift: number;
  hover_power: number;
  top_speed: number;
  /** How hard it can push level while it holds itself up, over its weight. */
  level_push: number;
  climb_speed: number;
  /** What its jets burn to hold it up, kg/s. */
  jet_burn: number;
}
const LIMIT_KEYS = ["weight", "most_lift", "hover_power", "top_speed", "level_push", "climb_speed", "jet_burn"] as const;

export interface FlyWorld {
  gravity: number;
  air_density: number;
  air_pressure: number;
}

/** What it can do here, from the kernel's flow; a sentence where the flow would not run. */
export async function flyLimits(k: DriveReader, f: FlyFigures, mass_kg: number, w: FlyWorld, thing: string): Promise<FlyLimits | string> {
  const { store_j: _s, fuel_kg: _f, load_kg: _l, ...own } = f;
  const inputs = Object.fromEntries(Object.entries({ ...own, vehicle_mass: mass_kg, ...w }).map(([n, value]) => [n, { value }]));
  const d = await k.derive({ flow: FLY_FLOW, inputs, start: PICTURE_DRAWN, thing });
  if (!d.ok) return d.message;
  const out = Object.fromEntries(LIMIT_KEYS.map((x) => [x, d.values[`fly.${x}`]?.value]));
  return LIMIT_KEYS.every((x) => Number.isFinite(out[x])) ? (out as unknown as FlyLimits) : "The flying sums gave no answer.";
}

/** Whether it leaves the ground here at all: a little lift to spare, or it only hops about. */
const SPARE = 1.05;
export const canFly = (L: Pick<FlyLimits, "weight" | "most_lift">): boolean => L.most_lift >= SPARE * L.weight;
/** Why it cannot: nothing for its blades to push, too little of it, or simply too heavy here. */
export function groundedWords(f: FlyFigures, L: FlyLimits, w: FlyWorld): string {
  if (canFly(L)) return "";
  const share = Math.round((100 * L.most_lift) / Math.max(1e-9, L.weight));
  if (!(f.jet_thrust > 0) && w.air_density < 1e-6) return "There is no air here for it to push on, so it cannot leave the ground.";
  return `Here it can hold up only ${share}% of its own weight, so it cannot leave the ground.`;
}

export interface FlyKeys extends DriveKeys {
  /** 1 up, -1 down, 0 keeps its height. */
  rise: number;
}

export interface FlyState extends DriveState {
  /** Off the ground. */
  aloft: boolean;
  /** How it leans: nose up and right side up, as a slope. */
  lean: { along: number; across: number };
  burnt_kg: number;
}

export const startFly = (x: number, y: number, z: number, faces_deg: number): FlyState => ({ x, y, z, heading: (faces_deg * Math.PI) / 180, speed: 0, up: 0, steer: 0, load: 1, gone_m: 0, used_j: 0, held: "", aloft: false, lean: { along: 0, across: 0 }, burnt_kg: 0 });

export interface FlyGround {
  /** The height its feet stand at, m. */
  heightAt(x: number, y: number): number;
  /** Whether something stands where its outline would be with its feet at this height, or there is no ground made there. */
  blocked(x: number, y: number, z: number, heading: number): boolean;
  /** Whether it could be put down there (not on water, nor on a slope it would slide off). */
  lands(x: number, y: number): boolean;
}

const STEP_S = 1 / 60;
/** The most it leans, as a slope: a little over 30 degrees, however much push it has to spare (fudge register, "How a small craft is flown"). */
const LEAN_MOST = 0.6;
/** Turning on the spot, radians a second, and how long the hand takes to get there, s. */
const TURN_S = 1.0;
const HAND_S = 0.35;
/** The highest it goes over the ground, m, how far it stays over what it is flying toward, and how far ahead it looks, s. */
export const CEILING_M = 1500;
const OVER_M = 4;
const AHEAD_S = 2.5;
/** What is kept back to come down on, as a share of what it set out with. */
const RESERVE = 0.05;

/** What is left to fly on, 0 to 1. */
export const flyLeft = (s: Pick<FlyState, "used_j" | "burnt_kg">, f: FlyFigures): number => Math.max(0, Math.min(Number.isFinite(f.store_j) && f.flight_power > 0 ? 1 - s.used_j / f.store_j : 1, f.jet_thrust > 0 && f.fuel_kg > 0 ? 1 - s.burnt_kg / f.fuel_kg : 1));
/** How much longer it can stay up, s, hanging still. */
export function flyTimeLeft(s: FlyState, f: FlyFigures, L: FlyLimits): number {
  const blades = f.flight_power > 0 && Number.isFinite(f.store_j) && L.hover_power > 0 ? (f.store_j * (1 - RESERVE) - s.used_j) / L.hover_power : Infinity;
  const jets = f.jet_thrust > 0 && L.jet_burn > 0 ? (f.fuel_kg * (1 - RESERVE) - s.burnt_kg) / L.jet_burn : Infinity;
  return Math.max(0, Math.min(blades, jets));
}

const toward = (v: number, to: number, by: number): number => v + Math.max(-by, Math.min(by, to - v));

/** Its motion over `dt` seconds. Pure: the state in is not touched. */
export function stepFly(s0: FlyState, keys: FlyKeys, f: FlyFigures, L: FlyLimits, mass_kg: number, w: FlyWorld, g: FlyGround, dt: number): FlyState {
  const s: FlyState = { ...s0, lean: { ...s0.lean } };
  let left = Math.min(0.25, Math.max(0, dt));
  while (left > 1e-9) {
    const h = Math.min(STEP_S, left);
    left -= h;
    s.steer = toward(s.steer, Math.max(-1, Math.min(1, keys.turn)), h / HAND_S);
    const here = g.heightAt(s.x, s.y);
    s.held = "";
    const spent = flyLeft(s, f) <= RESERVE;
    const flies = canFly(L) && !(spent && !s.aloft);
    if (!s.aloft) {
      s.load = 1;
      [s.speed, s.up, s.z] = [0, 0, here];
      s.lean.along = s.lean.across = 0;
      if (!flies) s.held = spent ? "empty" : keys.rise > 0 || keys.go !== 0 ? "thin" : "";
      if (!flies || keys.rise <= 0) continue;
      s.aloft = true;
    }
    s.load = 0;
    // As it burns what it carries it weighs less, so its jets need less.
    const lighter = Math.max(0.3, 1 - s.burnt_kg / mass_kg);
    const lean = Math.min(LEAN_MOST, L.level_push / lighter);
    const push = w.gravity * lean;
    const over = s.z - here;
    // Level: toward the speed asked for, by leaning; let go, it comes to rest and hangs there.
    const want = keys.brake ? 0 : keys.go > 0 ? L.top_speed : keys.go < 0 ? -Math.min(6, 0.3 * L.top_speed) : 0;
    const was = s.speed;
    s.speed = toward(s.speed, want, push * h);
    // It turns on the spot as fast as the hand asks, and at speed only as tight as it can lean.
    const rate = Math.min(TURN_S, push / Math.max(1e-3, Math.abs(s.speed)));
    s.heading += s.steer * rate * h;
    const along = (s.speed - was) / h / w.gravity + (Math.sign(s.speed) * 0.5 * w.air_density * f.drag_area * s.speed * s.speed) / (mass_kg * w.gravity);
    const across = (s.speed * s.steer * rate) / w.gravity;
    const soft = 1 - Math.exp(-4 * h);
    s.lean.along += (-Math.max(-LEAN_MOST, Math.min(LEAN_MOST, along)) - s.lean.along) * soft;
    s.lean.across += (-Math.max(-LEAN_MOST, Math.min(LEAN_MOST, across)) - s.lean.across) * soft;
    // Upright: as asked; higher by itself for ground rising ahead; and down by itself on the last of its store.
    const climb = Math.max(0.5, L.climb_speed);
    let rise = keys.rise > 0 ? climb : keys.rise < 0 ? -Math.min(8, Math.max(1.5, climb)) : 0;
    const [e, n] = [Math.sin(s.heading) * Math.sign(s.speed || 1), Math.cos(s.heading) * Math.sign(s.speed || 1)];
    if (Math.abs(s.speed) > 1) {
      let top = -Infinity;
      for (const t of [0.35, 0.7, 1]) top = Math.max(top, g.heightAt(s.x + e * Math.abs(s.speed) * AHEAD_S * t, s.y + n * Math.abs(s.speed) * AHEAD_S * t));
      if (s.z < top + OVER_M) rise = Math.max(rise, climb);
    }
    if (over > CEILING_M) rise = Math.min(rise, 0);
    if (spent) ((rise = -2), (s.held = "empty"));
    // Coming down it slows for the ground, and will not settle where it cannot stand.
    if (rise < 0) {
      const dry = g.lands(s.x, s.y);
      const gap = Math.max(0, over - (dry || spent ? 0 : OVER_M));
      if (!dry && !spent && gap < 0.5) s.held = "wet";
      rise = -Math.min(-rise, dry || spent ? 0.6 + Math.sqrt(1.2 * w.gravity * gap) : Math.sqrt(1.2 * w.gravity * gap));
    }
    const spare = w.gravity * Math.min(1, Math.max(0.1, L.most_lift / (L.weight * lighter) - 1));
    s.up = rise > s.up ? toward(s.up, rise, spare * h) : toward(s.up, rise, 0.6 * w.gravity * h);
    const nx = s.x + Math.sin(s.heading) * s.speed * h;
    const ny = s.y + Math.cos(s.heading) * s.speed * h;
    const nz = s.z + s.up * h;
    const next = g.heightAt(nx, ny);
    // Ground too steep to climb over in time stops it, as what stands there does.
    const wall = next > nz + 0.5 && Math.abs(s.speed) > 0.5;
    if (wall || g.blocked(nx, ny, Math.max(nz, next), s.heading)) {
      s.held = "blocked";
      s.speed = 0;
      // It may always climb out, and settle no lower than it is.
      if (s.up > 0 || !g.blocked(s.x, s.y, nz, s.heading)) s.z = nz;
      else s.up = 0;
    } else {
      s.gone_m += Math.hypot(nx - s.x, ny - s.y);
      [s.x, s.y, s.z] = [nx, ny, nz];
    }
    const drag = 0.5 * w.air_density * f.drag_area * Math.abs(s.speed) ** 3;
    if (f.flight_power > 0) s.used_j += Math.min(f.flight_power, L.hover_power + (drag + Math.max(0, s.up) * L.weight) / f.figure_of_merit) * h;
    if (f.jet_thrust > 0) s.burnt_kg += L.jet_burn * lighter * Math.sqrt(1 + s.lean.along ** 2 + s.lean.across ** 2) * h;
    const floor = g.heightAt(s.x, s.y);
    if (s.z <= floor || (s.up <= 0 && s.z <= floor + 0.02)) {
      s.z = floor;
      if (s.up <= 0 && Math.abs(s.speed) < 3) ((s.aloft = false), (s.speed = 0), (s.up = 0));
      else s.up = Math.max(0, s.up);
    }
  }
  return s;
}

/** A square of what stands on the ground, m. */
const COLUMN_M = 0.5;
const columnOf = (x: number, y: number): string => `${Math.floor(x / COLUMN_M)},${Math.floor(y / COLUMN_M)}`;
/** How high what is built stands over each square of ground, m above the site: nothing is flown through or under. */
export function columnsOf(model: Pick<BuiltModel, "positions" | "indices" | "formed">, stand: BuiltStand): Map<string, number> {
  const out = new Map<string, number>();
  for (const { positions: p, indices } of [{ positions: model.positions as ArrayLike<number>, indices: model.indices as ArrayLike<number> | undefined }, ...(model.formed ?? []).map((q) => ({ positions: q.positions as ArrayLike<number>, indices: undefined }))]) {
    const n = indices ? indices.length : p.length / 3;
    const corner = (i: number) => {
      const k = 3 * (indices ? indices[i]! : i);
      return builtPoint(stand, [p[k]!, p[k + 1]!, p[k + 2]!]);
    };
    for (let i = 0; i + 2 < n; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
      const long = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1]), Math.hypot(b[0] - c[0], b[1] - c[1]));
      const m = Math.min(400, Math.max(1, Math.ceil(long / (0.7 * COLUMN_M))));
      for (let u = 0; u <= m; u++)
        for (let v = 0; v <= m - u; v++) {
          const [q, t] = [u / m, v / m];
          const at = (k: 0 | 1 | 2) => a[k] + (b[k] - a[k]) * q + (c[k] - a[k]) * t;
          const id = columnOf(at(0), at(1));
          const z = at(2);
          if (!(out.get(id)! >= z)) out.set(id, z);
        }
    }
  }
  return out;
}
/** Whether anything of it is as high as a craft with its feet at `z`, at any of these points. */
export const columnsHit = (columns: ReadonlyMap<string, number>, points: readonly (readonly [number, number])[], z: number): boolean => points.some(([x, y]) => columns.get(columnOf(x, y))! > z);
