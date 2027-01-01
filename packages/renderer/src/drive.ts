// Driving a wheeled vehicle over the drawn ground (GV2). What it can do comes from the kernel's flow
// `sse.base.ground-drive`: how hard its wheels grip, how far they sink, the slope it climbs, how hard it turns and
// stops, from its own design and this world's gravity, air and ground. What is here is the motion between those limits,
// for the hand on the keys: it is feel, may differ from screen to screen, and nothing reads it but the path it leaves.
import { constant, PICTURE_DRAWN } from "../../ui-contract/src/index.ts";
import { builtPoint, lifted, type BuiltModel, type BuiltStand } from "./ground-built.ts";
import { frameOf, type PlacedPart } from "./ship-build.ts";

type V3 = [number, number, number];

type Quantity = { value: number };
/** The kernel doors this needs (a ViewSession has them). */
export interface DriveReader {
  readMatter(ask: { table?: string; id?: string }): Promise<{ ok: true; value: unknown } | { ok: false; message: string }>;
  derive(ref: { flow: string; inputs: Record<string, Quantity>; start?: string; thing?: string }): Promise<{ ok: true; values: Record<string, Quantity> } | { ok: false; message: string }>;
}

export const DRIVE_FLOW = "sse.base.ground-drive";

/** What a vehicle's own design says about driving it. */
export interface DriveFigures {
  wheel_count: number;
  /** A wheel's height and its tread's width. */
  wheel_width: number;
  tread_width: number;
  /** One wheel's motor, what share of it reaches the ground, and the fastest its gears let it turn. */
  wheel_power: number;
  drive_efficiency: number;
  geared_speed: number;
  track_width: number;
  /** Front axle to back axle, m. */
  base_m: number;
  /** Balance point above the ground, m. */
  weight_height: number;
  face_area: number;
  /** The tightest circle it turns, m, and the energy it sets out with, J. */
  turn_radius_m: number;
  store_j: number;
  /** What it is rated to carry on top of its own mass, kg. */
  load_kg: number;
}

const figureOf = (q: PlacedPart, k: string): number | undefined => (q.part as { figures?: Record<string, { v: number }> }).figures?.[k]?.v;

/** A design's driving figures, or why it has none. Its wheels are those it stands on (ground-built.ts `wheelsOf`). */
export function driveFigures(placed: readonly PlacedPart[]): DriveFigures | string {
  const wheels = placed.filter((q) => q.part.shape.look === "wheel");
  if (wheels.length < 3) return "It has too few wheels to drive.";
  const own = wheels.map((q) => ({ at: frameOf(q).c, r: q.part.shape.radius_m, b: q.part.shape.length_m, w: figureOf(q, "drive_w"), v: figureOf(q, "geared_m_s"), e: figureOf(q, "efficiency") }));
  if (own.some((w) => w.w === undefined || w.v === undefined)) return "Its wheels do not say how strong their motors are.";
  const mean = (f: (w: (typeof own)[number]) => number) => own.reduce((a, w) => a + f(w), 0) / own.length;
  const span = (k: 0 | 1 | 2) => Math.max(...own.map((w) => w.at[k])) - Math.min(...own.map((w) => w.at[k]));
  const sole = Math.min(...own.map((w) => w.at[2] - w.r));
  // The balance point, each part's mass at its middle; half its height where no part gives a mass.
  let [m, mz, top, wide] = [0, 0, 0, 0];
  for (const q of placed) {
    const { c } = frameOf(q);
    const t = figureOf(q, "mass_t") ?? 0;
    m += t;
    mz += t * (c[2] - sole);
    top = Math.max(top, c[2] - sole);
    wide = Math.max(wide, 2 * Math.abs(c[1]));
  }
  const first = (k: string) => placed.map((q) => figureOf(q, k)).find((v) => v !== undefined);
  const base_m = span(0);
  return {
    wheel_count: own.length,
    wheel_width: mean((w) => 2 * w.r),
    tread_width: mean((w) => w.b),
    wheel_power: mean((w) => w.w!),
    drive_efficiency: mean((w) => w.e ?? 0.8),
    geared_speed: Math.min(...own.map((w) => w.v!)),
    track_width: span(1),
    base_m,
    weight_height: Math.max(0.1, m > 0 ? mz / m : top / 2),
    face_area: Math.max(0.5, (span(1) + mean((w) => w.b)) * Math.max(top, mean((w) => 2 * w.r))),
    // A front pair turned as far as wheels usually go (35 degrees) where the design does not say.
    turn_radius_m: first("turn_radius_m") ?? base_m / 0.7,
    store_j: first("store_j") ?? Infinity,
    load_kg: 1000 * placed.reduce((a, q) => a + (figureOf(q, "load_t") ?? 0), 0),
  };
}

/** The ground under the wheels, as the flow asks for it: a sheet row's `wheels` group. */
export type WheelGround = Record<"sink_cohesive" | "sink_frictional" | "sink_exponent" | "ground_cohesion" | "ground_friction" | "shear_slide" | "tyre_loss", number>;
const GROUND_KEYS = ["sink_cohesive", "sink_frictional", "sink_exponent", "ground_cohesion", "ground_friction", "shear_slide", "tyre_loss"] as const;

/**
 * The sheet row the wheels run on. Loose ground is what an airless world's own bombardment grinds, or what air and
 * water lay down, the pairing the ground's creep already reads; where it is thinner than a rut is deep, what is under it.
 */
export const wheelRow = (o: { loose_m: number; airless: boolean; ice: boolean }): string => (o.loose_m >= LOOSE_LEAST_M ? (o.airless ? "lunar-soil-mature-mare" : "sediment") : o.ice ? "surface-ice" : "surface-rock");
/** A loose layer thinner than this is pressed flat at once, m: about a rut's depth (fudge register, "Loose ground thin enough to ignore"). */
export const LOOSE_LEAST_M = 0.03;

export async function readWheelGround(k: DriveReader, row: string): Promise<WheelGround | null> {
  const r = await k.readMatter({ table: "mixtures", id: row });
  const g = r.ok ? (r.value as { row?: { wheels?: Record<string, { v?: number }> } }).row?.wheels : undefined;
  if (!g) return null;
  const out = Object.fromEntries(GROUND_KEYS.map((x) => [x, g[x]?.v]));
  return GROUND_KEYS.every((x) => Number.isFinite(out[x])) ? (out as WheelGround) : null;
}

/** What it can do on one kind of ground: the flow's answers. */
export interface DriveLimits {
  /** Rut's depth, m. */
  sinkage: number;
  /** Rise over run it climbs, and the side slope that tips it over. */
  steepest_climb: number;
  tipping_slope: number;
  /** Hardest it turns and brakes, m/s². */
  hardest_turn: number;
  hardest_stop: number;
  top_speed: number;
  /** Held back on the level, N. */
  rolling_resistance: number;
  energy_per_metre: number;
}
const LIMIT_KEYS = ["sinkage", "steepest_climb", "tipping_slope", "hardest_turn", "hardest_stop", "top_speed", "rolling_resistance", "energy_per_metre"] as const;

export interface DriveWorld {
  gravity: number;
  air_density: number;
}

/** What it can do here, from the kernel's flow; a sentence where the flow would not run. */
export async function driveLimits(k: DriveReader, f: DriveFigures, mass_kg: number, w: DriveWorld, ground: WheelGround, thing: string): Promise<DriveLimits | string> {
  const { base_m: _b, turn_radius_m: _t, store_j: _s, load_kg: _l, ...own } = f;
  const inputs = Object.fromEntries(Object.entries({ ...own, ...ground, vehicle_mass: mass_kg, gravity: w.gravity, air_density: w.air_density }).map(([n, value]) => [n, { value }]));
  const d = await k.derive({ flow: DRIVE_FLOW, inputs, start: PICTURE_DRAWN, thing });
  if (!d.ok) return d.message;
  const out = Object.fromEntries(LIMIT_KEYS.map((x) => [x, d.values[`drive.${x}`]?.value]));
  return LIMIT_KEYS.every((x) => Number.isFinite(out[x])) ? (out as unknown as DriveLimits) : "The driving sums gave no answer.";
}

/** Where it is and how it moves: x east, y north, z up, m; heading clockwise from north, radians. */
export interface DriveState {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Along its nose, m/s (back is below zero), and upward. */
  speed: number;
  up: number;
  /** Which way the front wheels point, -1 left to 1 right. */
  steer: number;
  /** The weight its wheels carry now over its weight at rest: nothing in a bound, more as it comes down. */
  load: number;
  gone_m: number;
  used_j: number;
  /** What holds it, for the words on the screen. */
  held: "" | "blocked" | "steep" | "side" | "empty" | "thin" | "wet";
}

/** How heavy air is, kg/m3, by its pressure, what a mole of it weighs in grams (as the air's own page gives it), and how warm it is. */
export const airDensity = (pressure_pa: number, molar_g: number, t_k: number): number => (pressure_pa > 0 && molar_g > 0 && t_k > 0 ? (pressure_pa * molar_g) / 1000 / (constant("R_gas") * t_k) : 0);

export const startDrive = (x: number, y: number, z: number, faces_deg: number): DriveState => ({ x, y, z, heading: (faces_deg * Math.PI) / 180, speed: 0, up: 0, steer: 0, load: 1, gone_m: 0, used_j: 0, held: "" });

export interface DriveKeys {
  /** 1 on, -1 back, 0 neither; a throttle against its motion brakes. */
  go: number;
  /** -1 left to 1 right. */
  turn: number;
  brake: boolean;
}

export interface DriveGround {
  /** The height a wheel stands at, m. */
  heightAt(x: number, y: number): number;
  /** Whether something stands where the vehicle's own outline would be. */
  blocked(x: number, y: number, z: number, heading: number): boolean;
}

/** Longest step of the motion, s: the ground is read this often however slow the picture. */
const STEP_S = 1 / 60;
/** Its springs: how many times a second it would bob on them, and how much of a bob dies in each (fudge register, "A vehicle's springs"). */
const BOB_HZ = 1.5;
const DAMPED = 0.5;
/** How long the wheels take to swing from straight to hard over, s. */
const STEER_S = 0.5;

/** The ground's height under its middle, and how it rises along and across, over its own wheelbase and track. */
export function underWheels(g: DriveGround, f: Pick<DriveFigures, "base_m" | "track_width">, x: number, y: number, heading: number): { z: number; along: number; across: number } {
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  const [a, b] = [f.base_m / 2, f.track_width / 2];
  const at = (u: number, v: number) => g.heightAt(x + u * s + v * c, y + u * c - v * s);
  const [fr, fl, br, bl] = [at(a, b), at(a, -b), at(-a, b), at(-a, -b)];
  return { z: (fr + fl + br + bl) / 4, along: (fr + fl - br - bl) / (4 * a), across: (fr + br - fl - bl) / (4 * b) };
}

/** How far one that was put down touching something may go to be clear of it, m. */
const OFF_M = 10;

/** Its motion over `dt` seconds. Pure: the state in is not touched. */
export function stepDrive(s0: DriveState, keys: DriveKeys, f: DriveFigures, L: DriveLimits, mass_kg: number, w: DriveWorld, g: DriveGround, dt: number): DriveState {
  const s = { ...s0 };
  let left = Math.min(0.25, Math.max(0, dt));
  while (left > 1e-9) {
    const h = Math.min(STEP_S, left);
    left -= h;
    s.steer += Math.max(-h / STEER_S, Math.min(h / STEER_S, Math.max(-1, Math.min(1, keys.turn)) - s.steer));
    const here = underWheels(g, f, s.x, s.y, s.heading);
    const load = Math.min(2, s.load);
    const faced = s.heading;
    if (load > 0) {
      s.held = "";
      const lie = 1 / Math.sqrt(1 + here.along * here.along);
      const pull = -w.gravity * here.along * lie * Math.min(1, load);
      // Grip goes with the weight on the wheels: light over a crest, heavy as it comes down.
      const hold = L.hardest_stop * lie * load;
      const drag = (L.rolling_resistance / mass_kg) * lie * load;
      const empty = s.used_j >= f.store_j;
      const braking = keys.brake || (keys.go !== 0 && keys.go * s.speed < -0.05);
      let force = 0;
      if (keys.go !== 0 && !braking && !empty && keys.go * s.speed < L.top_speed) {
        const power = (f.wheel_count * f.wheel_power * f.drive_efficiency) / mass_kg;
        // The motors' power at this speed, never more than the wheels grip.
        // From rest its push is that at walking pace, or at its best speed where it never reaches one (a rover geared to crawl).
        force = keys.go * Math.min(hold, power / Math.max(Math.min(0.3, L.top_speed), Math.abs(s.speed), 1e-3));
      }
      if (empty) s.held = "empty";
      const slow = drag + (braking || (keys.go === 0 && Math.abs(s.speed) < 0.3) ? hold : 0);
      const free = s.speed + (pull + force) * h;
      // What holds it back only ever brings it to rest.
      s.speed = Math.sign(free) * Math.max(0, Math.abs(free) - slow * h);
      if (keys.go > 0 && s.speed < 0.05 && here.along > L.steepest_climb) s.held = "steep";
      // The motors never drive it past what the level run would reach; a hill may, and then they hold it back.
      if (Math.abs(s.speed) > L.top_speed) s.speed = Math.sign(s.speed) * Math.max(L.top_speed, Math.abs(s.speed) - hold * h);
      if (s.steer !== 0) {
        const r = Math.max(f.turn_radius_m / Math.abs(s.steer), (s.speed * s.speed) / Math.max(1e-6, L.hardest_turn * lie * load));
        s.heading += (Math.sign(s.steer) * s.speed * h) / r;
      }
      s.used_j += (Math.abs(force * s.speed) * mass_kg * h) / f.drive_efficiency;
    }
    const level = load > 0 ? 1 / Math.sqrt(1 + here.along * here.along) : 1;
    const nx = s.x + Math.sin(s.heading) * s.speed * level * h;
    const ny = s.y + Math.cos(s.heading) * s.speed * level * h;
    let next = underWheels(g, f, nx, ny, s.heading);
    const across = Math.abs(next.across);
    // A leaning vehicle goes over where the slope across it is steeper than its stance is wide: the driver stops short.
    const over = load > 0 && across > L.tipping_slope && across > Math.abs(here.across);
    // It never turns or rolls into anything, so it can always back away; one put down touching something may drive off it, no further than OFF_M.
    if (over || (g.blocked(nx, ny, next.z, s.heading) && !(s.gone_m < OFF_M && g.blocked(s.x, s.y, here.z, faced)))) {
      s.speed = 0;
      s.heading = faced;
      s.held = over ? "side" : "blocked";
      next = here;
    } else {
      s.gone_m += Math.hypot(nx - s.x, ny - s.y);
      [s.x, s.y] = [nx, ny];
    }
    // On its springs: they push up and never pull down, so where gravity is weak a crest throws it and it bounds.
    const bob = 2 * Math.PI * BOB_HZ;
    const lift = Math.max(0, w.gravity - bob * bob * (s.z - next.z) - 2 * DAMPED * bob * (s.up - (next.z - here.z) / h));
    s.load = lift / w.gravity;
    s.up += (lift - w.gravity) * h;
    s.z += s.up * h;
    // The springs' end stops: the hull never goes into the ground.
    if (s.z < next.z - f.wheel_width / 4) [s.z, s.up] = [next.z - f.wheel_width / 4, Math.max(s.up, 0)];
  }
  return s;
}

/** How far it still goes at this rate, m. */
export const rangeLeft = (s: Pick<DriveState, "used_j">, f: DriveFigures, L: DriveLimits): number => Math.max(0, f.store_j - s.used_j) / Math.max(1e-6, L.energy_per_metre);

/** The path it leaves: a point each time it has gone this far or turned this much, so a straight run is a few points. */
export function keepPath(path: [number, number, number][], s: DriveState, t_s: number, last: { heading: number }): boolean {
  const p = path.at(-1);
  const gone = p ? Math.hypot(s.x - p[1], s.y - p[2]) : Infinity;
  if (p && gone < 1) return false;
  if (p && gone < 20 && Math.abs(s.heading - last.heading) < 0.12) return false;
  path.push([t_s, s.x, s.y]);
  last.heading = s.heading;
  return true;
}

// ── What it runs into ──

/** A square of what stands on the ground, m: a quarter of the smallest vehicle's width. */
const CELL_M = 0.35;
const cellOf = (x: number, y: number): string => `${Math.floor(x / CELL_M)},${Math.floor(y / CELL_M)}`;

/**
 * The squares of ground a built thing stands in a vehicle's way over: wherever its skin is higher than a wheel climbs
 * and lower than the vehicle's top. So a pad's ramp is driven up, a raised room is driven under where there is room to,
 * and a leg is not driven through. `ground` is the bare ground's height.
 */
export function inTheWay(model: Pick<BuiltModel, "positions" | "normals" | "indices" | "floors" | "formed" | "bounds">, stand: BuiltStand, ground: (x: number, y: number) => number, low_m: number, high_m: number): Set<string> {
  const out = new Set<string>();
  const skins: { positions: ArrayLike<number>; indices?: ArrayLike<number> }[] = [{ positions: stand.levels && model.floors ? lifted(model as BuiltModel, stand.levels).positions : model.positions, indices: model.indices }, ...(model.formed ?? [])];
  for (const { positions: p, indices } of skins) {
    const n = indices ? indices.length : p.length / 3;
    const corner = (i: number): V3 => {
      const k = 3 * (indices ? indices[i]! : i);
      return builtPoint(stand, [p[k]!, p[k + 1]!, p[k + 2]!]);
    };
    for (let i = 0; i + 2 < n; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
      const long = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]));
      const m = Math.max(1, Math.ceil(long / (0.7 * CELL_M)));
      for (let u = 0; u <= m; u++)
        for (let v = 0; v <= m - u; v++) {
          const [s, t] = [u / m, v / m];
          const x = a[0] + (b[0] - a[0]) * s + (c[0] - a[0]) * t;
          const y = a[1] + (b[1] - a[1]) * s + (c[1] - a[1]) * t;
          const id = cellOf(x, y);
          if (out.has(id)) continue;
          const over = a[2] + (b[2] - a[2]) * s + (c[2] - a[2]) * t - ground(x, y);
          if (over > low_m && over < high_m) out.add(id);
        }
    }
  }
  return out;
}

/** Points round a vehicle's outline and down its middle, close enough together that no square slips between them. */
export function vehicleEdge(half: { along: number; across: number }, x: number, y: number, heading: number): [number, number][] {
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  const [m, n] = [Math.max(2, Math.ceil((2 * half.along) / CELL_M)), Math.max(2, Math.ceil((2 * half.across) / CELL_M))];
  const out: [number, number][] = [];
  for (let i = 0; i <= m; i++)
    for (let j = 0; j <= n; j++) {
      if (i > 0 && i < m && j > 0 && j < n) continue;
      const [u, v] = [half.along * ((2 * i) / m - 1), half.across * ((2 * j) / n - 1)];
      out.push([x + u * s + v * c, y + u * c - v * s]);
    }
  return out;
}

export const cellsHit = (cells: ReadonlySet<string>, points: readonly (readonly [number, number])[]): boolean => points.some(([x, y]) => cells.has(cellOf(x, y)));
