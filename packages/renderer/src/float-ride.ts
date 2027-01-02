// Anything afloat riding the drawn waves (FL4): the kernel says how far each wave train lifts and leans it (`float_craft`
// rides), and here those are summed at the picture's own second, on the same trains the water is drawn with.
import type { FloatAsk, FloatRest, FloatRide, FloatSettling, Hull } from "../../ui-contract/src/index.ts";
import type { BuiltStand } from "./ground-built.ts";
import type { TrainDraw } from "./sea.ts";

type V3 = [number, number, number];
/** How far it is lifted, metres, and which way and how far its top is tipped, radians east and north. */
export interface Ridden {
  rise_m: number;
  east: number;
  north: number;
}

const real = (trains: readonly TrainDraw[]) => trains.filter((t) => t.a > 0 && t.k > 0 && t.w > 0);
/** The trains as `float_craft` asks for them. `heading_rad`: the way its length points, from east; missing for one that
 * stands on its end, which has none, so every wave meets it end on. */
export const wavesFor = (trains: readonly TrainDraw[], heading_rad?: number): NonNullable<FloatAsk["waves"]> =>
  real(trains).map((t) => ({ wavelength_m: (2 * Math.PI) / t.k, amplitude_m: t.a, period_s: (2 * Math.PI) / t.w, along_deg: heading_rad === undefined ? 0 : ((t.dir - heading_rad) * 180) / Math.PI }));

/** How it rides at a place and second. `rides` is the kernel's answer to `wavesFor(trains, heading_rad)`. */
export function afloatRide(trains: readonly TrainDraw[], rides: readonly FloatRide[], x: number, y: number, t_s: number, heading_rad?: number): Ridden {
  const out: Ridden = { rise_m: 0, east: 0, north: 0 };
  real(trains).forEach((t, i) => {
    const r = rides[i];
    if (!r) return;
    const at = t.k * (x * Math.cos(t.dir) + y * Math.sin(t.dir)) - t.w * t_s + t.phase;
    out.rise_m += r.rise_m * Math.sin(at + r.rise_lag);
    // The water's face rises ahead of a crest that has gone by: its top tips back from the way the surface climbs.
    const lean = (-r.lean_deg * Math.PI * Math.cos(at + r.lean_lag)) / 180;
    const roll = (-r.roll_deg * Math.PI * Math.cos(at + r.roll_lag)) / 180;
    const h = heading_rad ?? t.dir;
    out.east += lean * Math.cos(h) - roll * Math.sin(h);
    out.north += lean * Math.sin(h) + roll * Math.cos(h);
  });
  return out;
}

/** A share of a ride: all of it afloat, none once it has left. */
export const eased = (r: Ridden, share: number): Ridden => ({ rise_m: r.rise_m * share, east: r.east * share, north: r.north * share });

/** A thing's stand carried by the waves: lifted, and tipped about the point on the surface it floats round. */
export function ridden(s: BuiltStand, r: Ridden, surface_z: number, at: readonly [number, number] = [0, 0]): BuiltStand {
  const a = Math.hypot(r.east, r.north);
  const [e, n] = a > 1e-9 ? [r.east / a, r.north / a] : [1, 0];
  const [c, d] = [Math.cos(a), Math.sin(a)];
  // Up and the way it tips turn into each other; the way across them stays.
  const tip = (v: V3): V3 => {
    const o = v[0] * e + v[1] * n;
    const o2 = o * c + v[2] * d;
    return [v[0] + (o2 - o) * e, v[1] + (o2 - o) * n, v[2] * c - o * d];
  };
  const p = tip([s.origin[0]! - at[0], s.origin[1]! - at[1], s.origin[2]! - surface_z]);
  return { ...s, origin: [p[0] + at[0], p[1] + at[1], p[2] + surface_z + r.rise_m], axes: s.axes.map((v) => tip(v as V3)) as BuiltStand["axes"] };
}

/** How a craft lies at a moment after it came down on a liquid (the kernel's `splash.settling`, then `rest`), ridden by
 * the waves: its foot, and the way its top points. `toward_rad`: the way it leans over, from east. */
export function lies(splash: { hull: Pick<Hull, "mass_at_m">; rest: FloatRest | null; settling: readonly FloatSettling[] }, since_s: number, surface_z: number, at: readonly [number, number], toward_rad: number, ride: Ridden | null = null): { foot: V3; up: V3; settled: boolean } | null {
  const s = splash.settling;
  const last = s.at(-1);
  if (!last && !splash.rest) return null;
  const i = s.findIndex((q) => q.t_s >= since_s);
  const settled = i < 0;
  let { mass_over_m: z, lean_deg: lean } = settled ? (splash.rest ?? last!) : s[i]!;
  if (i > 0) {
    const [a, b] = [s[i - 1]!, s[i]!];
    const k = (since_s - a.t_s) / Math.max(1e-6, b.t_s - a.t_s);
    ((z = a.mass_over_m + k * (b.mass_over_m - a.mass_over_m)), (lean = a.lean_deg + k * (b.lean_deg - a.lean_deg)));
  }
  const a = (lean * Math.PI) / 180;
  const up: V3 = [Math.sin(a) * Math.cos(toward_rad), Math.sin(a) * Math.sin(toward_rad), Math.cos(a)];
  const long = splash.hull.mass_at_m;
  const foot: V3 = [at[0] - long * up[0], at[1] - long * up[1], surface_z + z - long * up[2]];
  if (!ride) return { foot, up, settled };
  const r = ridden({ origin: foot, axes: [up, [1, 0, 0], [0, 1, 0]], foundation_m: 0 }, ride, surface_z, at);
  return { foot: r.origin as V3, up: r.axes[0] as V3, settled };
}
