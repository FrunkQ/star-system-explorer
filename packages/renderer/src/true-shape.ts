// A world's shape in True (TA6, audit item R4 oblateness): how much its spin flattens it, from the kernel's
// Darwin-Radau flow `sse.base.body-shape` (packs/base-physics/flows/body-shape.json) on the world's own mass, radius,
// day and moment of inertia factor from `resolved_system`. A result, never a setting: a world whose facts lack any of
// the four is drawn round, and the reason is said. Nothing here is typed in.
import { say, type Json } from "../../ui-contract/src/index.ts";

export interface TrueShape {
  /** Flattening (Re - Rp) / Re. */
  f: number;
  equatorial_radius_m: number;
  polar_radius_m: number;
  /**
   * P10b: a moon locked to what it circles is stretched toward it (`sse.base.body-tidal-shape`): its three semi-axes
   * over its mean radius, x toward its host, y along its orbit, z its pole. Absent for a world that turns freely.
   */
  stretch?: [number, number, number];
  /** Plain words for the HUD note. */
  said: string;
}

/** The kernel doors this needs (a ViewSession has them). */
export interface ShapeReader {
  resolvedSystem(system: string): Promise<{ ok: true; result: { facts: Record<string, Record<string, Json>>; surfaces?: readonly { address: string; locked?: boolean }[] } } | { ok: false; message: string }>;
  derive(ref: { flow: string; inputs: Record<string, { value: number; unit?: string }> }): Promise<{ ok: true; values: Record<string, { value: number }> } | { ok: false; message: string }>;
}

export const SHAPE_FLOW = "sse.base.body-shape";
/** P10b: the figure of a moon that always faces what it circles. */
export const TIDAL_SHAPE_FLOW = "sse.base.body-tidal-shape";

/** The facts the flow reads, by its input name. */
const FACTS: Readonly<Record<string, string>> = { mass: "body.mass", radius: "body.radius", rotation_period: "body.rotation_period", inertia_factor: "body.moment_of_inertia_factor" };
const UNITS: Readonly<Record<string, string>> = { mass: "kg", radius: "m", rotation_period: "s", inertia_factor: "one" };

/** A number fact, whether stored bare or as { value }. */
const num = (v: Json | undefined): number | null => (typeof v === "number" ? v : v && typeof v === "object" && !Array.isArray(v) && typeof v.value === "number" ? v.value : null);

/**
 * A moon locked to its host (the kernel's surface record says so, from its locking time against its age): its tidal
 * figure from the kernel's flow on its own mass, radius and inertia factor and its host's mass and its orbit. Null when
 * it is not locked or its facts lack one of these (then it is drawn as a free spinner, or round).
 */
async function readTidalShape(k: ShapeReader, facts: Record<string, Json>, all: Record<string, Record<string, Json>>, locked: boolean): Promise<TrueShape | null> {
  if (!locked) return null;
  const host = typeof facts["orbit.host"] === "string" ? all[facts["orbit.host"] as string] : undefined;
  const vals = { mass: num(facts["body.mass"]), radius: num(facts["body.radius"]), inertia_factor: num(facts["body.moment_of_inertia_factor"]), host_mass: num(host?.["body.mass"]), semi_major_axis: num(facts["orbit.semi_major_axis"]) };
  const units: Record<keyof typeof vals, string> = { mass: "kg", radius: "m", inertia_factor: "one", host_mass: "kg", semi_major_axis: "m" };
  const inputs: Record<string, { value: number; unit: string }> = {};
  for (const [n, v] of Object.entries(vals) as [keyof typeof vals, number | null][]) {
    if (v === null || !Number.isFinite(v) || v <= 0) return null;
    inputs[n] = { value: v, unit: units[n] };
  }
  const d = await k.derive({ flow: TIDAL_SHAPE_FLOW, inputs });
  if (!d.ok) return null;
  const a = d.values["shape.long_radius"]?.value;
  const b = d.values["shape.middle_radius"]?.value;
  const c = d.values["shape.short_radius"]?.value;
  if (!(a && b && c && a >= b && b >= c && c > 0)) return null;
  // Over the mean radius of the same volume, so the drawn body keeps its size.
  const m = Math.cbrt(a * b * c);
  const f = (a - c) / a;
  return { f, equatorial_radius_m: a, polar_radius_m: c, stretch: [a / m, b / m, c / m], said: `stretched toward what it circles, which it always faces: ${km(a)} by ${km(b)} by ${km(c)} (tide and spin, Dermott and Thomas 1988)` };
}

const km = (m: number): string => say(m, "length", { class: "moon", what: "size" }, { sig: 3 }).text;

/** A world's spin-flattened shape, or a locked moon's stretched one, or why it is drawn round. */
export async function readTrueShape(k: ShapeReader, system: string, body: string): Promise<TrueShape | string> {
  const rs = await k.resolvedSystem(system);
  if (!rs.ok) return rs.message;
  const facts = rs.result.facts[body] ?? {};
  const locked = rs.result.surfaces?.find((x) => x.address === body)?.locked === true;
  const tidal = await readTidalShape(k, facts, rs.result.facts, locked);
  if (tidal) return tidal;
  const inputs: Record<string, { value: number; unit: string }> = {};
  const missing: string[] = [];
  for (const [name, key] of Object.entries(FACTS)) {
    const v = num(facts[key]);
    if (v === null || !Number.isFinite(v) || v === 0) missing.push(key);
    // A world turning backwards flattens just the same.
    else inputs[name] = { value: Math.abs(v), unit: UNITS[name]! };
  }
  if (missing.length) return `drawn round: its facts lack ${missing.join(", ")}`;
  const d = await k.derive({ flow: SHAPE_FLOW, inputs });
  if (!d.ok) return `drawn round: ${d.message}`;
  const f = d.values["shape.flattening"]?.value;
  const re = d.values["shape.equatorial_radius"]?.value;
  const rp = d.values["shape.polar_radius"]?.value;
  if (!(typeof f === "number" && f >= 0 && f < 0.5 && re && rp)) return "drawn round: the shape flow gave no flattening";
  return { f, equatorial_radius_m: re, polar_radius_m: rp, said: `flattened by its spin: the pole ${say(f, "share", { class: "planet" }, { sig: 2 }).text} shorter than the equator (Darwin-Radau)` };
}

/**
 * A body's own axes in a drawing's space from its pole and the way to its host: x toward the host (made square to the
 * pole), z the pole, y = z × x. For a locked moon drawn with no spin frame of its own.
 */
export function towardBasis(pole: readonly [number, number, number], toward: readonly [number, number, number]): [[number, number, number], [number, number, number], [number, number, number]] {
  type V = [number, number, number];
  const unit = (v: V): V => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const dot = (u: readonly number[], v: readonly number[]) => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const z = unit([...pole] as V);
  const square = (t: readonly number[]): V => [t[0]! - z[0] * dot(t, z), t[1]! - z[1] * dot(t, z), t[2]! - z[2] * dot(t, z)];
  let x = square(toward);
  // Seen down the pole the host gives no direction: any line square to the pole will do.
  if (Math.hypot(x[0], x[1], x[2]) < 1e-12) x = square(Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
  x = unit(x);
  const y: V = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return [x, y, z];
}

/**
 * The scale along the equator and along the pole that keeps the drawn volume: a sphere of radius 1 becomes an
 * ellipsoid with a (1 - f) = c, a² c = 1.
 */
export function flattenScale(f: number): { equator: number; pole: number } {
  const a = Math.cbrt(1 / (1 - f));
  return { equator: a, pole: a * (1 - f) };
}
