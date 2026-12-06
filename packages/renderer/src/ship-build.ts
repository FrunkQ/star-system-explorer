// The ship builder's model (CM14a, compound ships design 8A.4, 8B.1 and rulings 14A.2 to 14A.4, with Alex's two modes
// of 27 Nov 11:47): a ship is palette parts clipped at their connection points, kept as a recipe. This file lays a
// recipe out as the designer's pieces (so the plans and the 3D model draw it exactly as they draw any ship), sums what
// the parts carry into a ship record the kernel judges, sets a plan's budgets beside what is built, and turns a ship
// the old generator laid out into parts (so the catalogue opens in the builder until every ship is saved as parts).
//
// Nothing here is physics: placing is geometry, totals are sums of the parts' own figures, propellant mass is a tank's
// room times the sheet's density, and every judgement (what it can do at a world, its power books) is the kernel's.

import { sayNumber, shapeArea, stretchPart, type KindMass, type Part, type PartKind, type PartsPalette } from "../../ui-contract/src/index.ts";
import { constant } from "../../ui-contract/src/index.ts";
import { driveFacts, type Propellants, type ShipRecord } from "./ship.ts";
import { wallKey, type TankWall, type TrussMass } from "./ship-walls.ts";
import { needsOf, type DesignRules, type DesignShip, type Piece, type ShipLayout, type SystemKind } from "./ship-design.ts";

/** The builder's paint swatches (the mock-up's): a build's own colours, kept in its recipe like its name. */
export const PAINT_SWATCHES: readonly string[] = ["#C8402A", "#E0A030", "#2E7D5B", "#2B5FA8", "#5B3F8C", "#ECEFF4", "#3A3F47", "#151619"];

/** Where a part sits on the one it clips to: in front of it, behind it, on its hull, inside its bay, or standing out
 * from one of its side ports (its own axis turned to the port's facing: a station module off a node, a truss across). */
export type BuildPlace = "front" | "behind" | "hull" | "bay" | "port";

/** A part's own axes in the build's frame, column by column: along it (stern to nose), across it, and up. */
export type Axes = [number, number, number, number, number, number, number, number, number];
export const SQUARE: Axes = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** One part of a build: a palette part, resized, clipped to another (none for the root), turned and painted. */
export interface BuiltPart {
  key: string;
  part: string;
  length_m?: number;
  radius_m?: number;
  on?: string;
  place?: BuildPlace;
  /** On the hull: the share along the carrier from its stern (0) to its nose (1), and the clock (0 up, 90 to +y). */
  along?: number;
  clock_deg?: number;
  /** The builder's turn about the joint (a recipe value, never a kernel fact). */
  turn_deg?: number;
  /** At a port: which of the carrier's port points (its id, `port1`...); missing is its first port not yet taken. */
  point?: string;
  /** Turned end for end: nose to nose in front, tail to tail behind, nose first into a port (a CSM docked to its
   * lander, a Soyuz on a station's aft port). */
  flip?: boolean;
  /** At a port: lying across it instead of standing out from it, centred on the port and resting on it (a truss on
   * its saddle over a lab). It runs along the carrier's across axis, or its up when the port faces across. */
  across?: boolean;
  /** In front or behind, off the axis: this far out at `clock_deg` (an engine in a cluster under its stage). */
  ring_m?: number;
  /** Its mass is already inside this placed part's own figure (a launcher's engines: a stage's dry mass counts them),
   * so the sum says so and does not count it twice. */
  mass_in?: string;
  /** What a tank holds (a base-nav fuel id); missing is the ship's first fuel. */
  fuel?: string;
  /** A finish or a colour (#rrggbb). */
  paint?: string;
  /** A drive whose figures its part does not give yet (a tech advance's): the push and exhaust speed stated by the
   * record it came from, with that record named. */
  drive?: { thrust_n: number; exhaust_km_s: number; src: string };
  /** Copies clipped together round a hull ("Clip on x2" to "x4"): they share this id and move and paint together. */
  sym?: string;
}

/** A build: everything needed to rebuild the same ship anywhere. Saved with the construct in place of the old style recipe. */
export interface BuildRecipe {
  format: "sse.build/1";
  name: string;
  parts: BuiltPart[];
  /** The ship's fuels, first is the one tanks hold unless a tank says otherwise. */
  fuels?: string[];
  crew?: number;
  cargo_t?: number;
  /** The catalogue ship it was opened from. */
  from?: string;
  /** Structure no part counts yet (tank walls, frame, wiring): carried over from the catalogue record a build was
   * opened from, until the parts' own masses are read, and said so. */
  structure_t?: number;
  /** Build to a plan: the record whose needs set the budgets (Alex: "fix the basic capabilities of a ship"). */
  plan?: DesignShip;
  /** Fit-out (Alex 29 Nov 02:17, on the designer): shielding round the crew rooms, aluminium-equivalent g/cm2, the
   * measure the route planner's dose sums read (NAV ship `shield`). */
  shield_g_cm2?: number;
  /** Fit-out: crew fittings by the palette's fitting id, each a count (seats, couches, berths). */
  fittings?: Record<string, number>;
}

/** A part placed: its resized palette part, where its stern sits on the axis, and its centre line off the axis. */
export interface PlacedPart {
  key: string;
  part: Part;
  x0: number;
  y: number;
  z: number;
  /** Panels and dishes: which way they reach (degrees, clock), from where they meet the carrier. */
  roll_deg: number;
  built: BuiltPart;
  /** Its centre and its own axes in the build's frame. Missing (or square axes) is a part on a line parallel to x,
   * its centre at x0 plus half its length: every part was, before ports and flips. */
  c?: [number, number, number];
  m?: Axes;
  /** At a port: which of the carrier's ports it took. */
  point?: string;
}

/** A connection point not yet used, where the builder offers a clip. */
export interface FreePoint {
  key: string;
  place: BuildPlace;
  /** Where it is, in the layout frame (after the stern is moved to 0). */
  at: [number, number, number];
  size_m: number;
  /** Hull points: the share along and clock a part dropped there takes. */
  along?: number;
  clock_deg?: number;
  /** A port point's id, for a part dropped there; `flip` for the nose-to-nose offer at a free front. */
  point?: string;
  flip?: boolean;
  /** Which way it faces in the layout frame (a unit vector): a front along the part's axis, a behind against it, a port
   * as the part gives it. Hull stations face out from the axis. */
  facing?: [number, number, number];
  /** What may pass across it, as the part gives it. */
  lines?: string[];
  label: string;
}

const SYSTEM_OF: Record<PartKind, SystemKind> = {
  stage: "tanks",
  engine: "drive",
  tank: "tanks",
  habitat: "crew",
  node: "spine",
  truss: "spine",
  power: "sensors",
  solar: "wings",
  radiator: "radiators",
  bay: "bay",
  pod: "cargo",
  sensor: "sensors",
  dish: "sensors",
  shield: "shield",
  legs: "legs",
  wing: "wings",
  weapon: "sensors",
  light: "sensors",
};

const FLAT: readonly string[] = ["panel", "dish"];

/** A part as built: the palette's, stretched and widened to the recipe's size by its own law. */
export function partAsBuilt(b: BuiltPart, palette: PartsPalette): { part: Part; note?: string } | null {
  const p = palette.parts.find((x) => x.id === b.part);
  if (!p) return null;
  if (b.length_m === undefined && b.radius_m === undefined) return { part: p };
  return stretchPart(p, { ...(b.length_m !== undefined ? { length_m: b.length_m } : {}), ...(b.radius_m !== undefined ? { radius_m: b.radius_m } : {}) });
}

const rad = (d: number) => (d * Math.PI) / 180;

// Axes as columns: m·v, m·n, and the few fixed turns a joint makes.
const mv = (m: Axes, v: readonly number[]): [number, number, number] => [m[0] * v[0]! + m[3] * v[1]! + m[6] * v[2]!, m[1] * v[0]! + m[4] * v[1]! + m[7] * v[2]!, m[2] * v[0]! + m[5] * v[1]! + m[8] * v[2]!];
const unit = (v: readonly number[]): [number, number, number] => {
  const n = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
  return [v[0]! / n, v[1]! / n, v[2]! / n];
};
const mm = (a: Axes, b: Axes): Axes => [...mv(a, b.slice(0, 3)), ...mv(a, b.slice(3, 6)), ...mv(a, b.slice(6, 9))] as Axes;
const cross = (a: readonly number[], b: readonly number[]): [number, number, number] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
/** End for end about the part's own up: along and across reversed, up kept. */
const END_FOR_END: Axes = [-1, 0, 0, 0, -1, 0, 0, 0, 1];
/** A turn about the part's own axis (the builder's turn at a joint). */
const aboutAxis = (deg: number): Axes => {
  const a = rad(deg);
  const c = Math.round(Math.cos(a) * 1e12) / 1e12;
  const n = Math.round(Math.sin(a) * 1e12) / 1e12;
  return [1, 0, 0, 0, c, n, 0, -n, c];
};
/** Axes whose along points at `f` (a port's facing, in the carrier's own frame), up kept where it can be. */
function facingAxes(f: readonly number[]): Axes {
  const l = Math.hypot(f[0]!, f[1]!, f[2]!) || 1;
  const x = [f[0]! / l, f[1]! / l, f[2]! / l];
  if (Math.abs(x[0]!) > 0.9) return x[0]! > 0 ? SQUARE : END_FOR_END;
  const z = Math.abs(x[2]!) > 0.9 ? [-Math.sign(x[2]!), 0, 0] : [0, 0, 1];
  return [...x, ...cross(z, x), ...z] as Axes;
}
const isSquare = (m: Axes | undefined) => !m || m.every((v, i) => Math.abs(v - SQUARE[i]!) < 1e-12);
/** A placed part's centre and axes (filled in for parts laid out before ports and flips). */
export function frameOf(q: PlacedPart): { c: [number, number, number]; m: Axes } {
  return { c: q.c ?? [q.x0 + q.part.shape.length_m / 2, q.y, q.z], m: q.m ?? SQUARE };
}
/** A point in a part's own frame (x from its stern, as connection points give them) in the build's frame. */
export function partToBuild(q: PlacedPart, at: readonly number[]): [number, number, number] {
  const { c, m } = frameOf(q);
  const d = mv(m, [at[0]! - q.part.shape.length_m / 2, at[1]!, at[2]!]);
  return [c[0] + d[0], c[1] + d[1], c[2] + d[2]];
}
/** How far back along the build's x a turned part reaches from its centre: a body by its length or its radius as its
 * axes lie; a flat part (its centre is its root) by its length and its reach out along its clock. */
function backX(p: Part, m: Axes, roll_deg: number): number {
  const L = p.shape.length_m / 2;
  if (FLAT.includes(p.shape.hint)) {
    const span = p.shape.span_m ?? Math.max(4 * p.shape.radius_m, p.shape.length_m);
    const reach = mv(m, [0, Math.sin(rad(roll_deg)), Math.cos(rad(roll_deg))]);
    return Math.abs(m[0]) * L + Math.max(0, -reach[0] * span);
  }
  return Math.abs(m[0]) * L + (Math.abs(m[3]) + Math.abs(m[6])) * p.shape.radius_m;
}

/** Lay a recipe out: the root on the axis, each part where its place puts it on its carrier, the stern moved to 0. Parts
 * whose carrier is missing, or that come before it, are left out and named. A part on a turned carrier, at a port or
 * flipped is laid out by its frame (centre and axes); every other part keeps the line parallel to x it always had. */
export function placeBuild(r: BuildRecipe, palette: PartsPalette): { placed: PlacedPart[]; notes: string[] } {
  const notes: string[] = [];
  const placed: PlacedPart[] = [];
  const byKey = new Map<string, PlacedPart>();
  for (const b of r.parts) {
    const got = partAsBuilt(b, palette);
    if (!got) {
      notes.push(`${b.key}: the part ${b.part} is not on the palette (a pack that is not loaded?), so it is left out.`);
      continue;
    }
    if (got.note) notes.push(got.note);
    const p = got.part;
    const L = p.shape.length_m;
    const R = p.shape.radius_m;
    const flat = FLAT.includes(p.shape.hint);
    const carrier = b.on === undefined ? undefined : byKey.get(b.on);
    const place = b.place ?? "front";
    let at: PlacedPart;
    if (b.on !== undefined && !carrier) {
      notes.push(`${b.key} is clipped to ${b.on}, which is not in the build before it, so it is left out.`);
      continue;
    }
    const square = !carrier || isSquare(carrier.m);
    if (square && place !== "port" && !b.flip) {
      if (!carrier) at = { key: b.key, part: p, x0: 0, y: 0, z: 0, roll_deg: b.turn_deg ?? 0, built: b };
      else {
        const c = carrier.part.shape;
        // A ring of copies (an engine cluster) sits off the axis at its clock; one on the axis has none.
        const ry = b.ring_m ? b.ring_m * Math.sin(rad(b.clock_deg ?? 0)) : 0;
        const rz = b.ring_m ? b.ring_m * Math.cos(rad(b.clock_deg ?? 0)) : 0;
        if (place === "front") at = { key: b.key, part: p, x0: carrier.x0 + c.length_m, y: carrier.y + ry, z: carrier.z + rz, roll_deg: 0, built: b };
        else if (place === "behind") at = { key: b.key, part: p, x0: carrier.x0 - L, y: carrier.y + ry, z: carrier.z + rz, roll_deg: 0, built: b };
        else if (place === "bay") {
          at = { key: b.key, part: p, x0: carrier.x0 + (c.length_m - L) / 2, y: carrier.y, z: carrier.z, roll_deg: 0, built: b };
          if (L > c.length_m || R > c.radius_m) notes.push(`${b.key} is bigger than the bay it sits in (${p.name} in ${carrier.part.name}): the bay wants stretching.`);
        } else {
          const clock = b.clock_deg ?? 0;
          const along = Math.min(1, Math.max(0, b.along ?? 0.5));
          const surface = c.radius_m + (flat ? 0 : R);
          const xc = carrier.x0 + along * c.length_m;
          // Clock 0 is up (+z) and 90 is towards +y.
          const y = carrier.y + surface * Math.sin(rad(clock));
          const z = carrier.z + surface * Math.cos(rad(clock));
          at = { key: b.key, part: p, x0: xc - L / 2, y, z, roll_deg: clock + (b.turn_deg ?? 0), built: b };
        }
      }
    } else {
      // By frame: the root (only when flipped), or a part on a turned carrier, at a port, or turned end for end.
      let c: [number, number, number] = [L / 2, 0, 0];
      let m: Axes = SQUARE;
      let roll = 0;
      let point: string | undefined;
      if (carrier) {
        const cf = frameOf(carrier);
        const Lc = carrier.part.shape.length_m;
        const cs = carrier.part.shape;
        const off = (v: readonly number[]) => {
          const d = mv(cf.m, v);
          return [cf.c[0] + d[0], cf.c[1] + d[1], cf.c[2] + d[2]] as [number, number, number];
        };
        m = cf.m;
        const ry = b.ring_m ? b.ring_m * Math.sin(rad(b.clock_deg ?? 0)) : 0;
        const rz = b.ring_m ? b.ring_m * Math.cos(rad(b.clock_deg ?? 0)) : 0;
        if (place === "front") c = off([Lc / 2 + L / 2, ry, rz]);
        else if (place === "behind") c = off([-Lc / 2 - L / 2, ry, rz]);
        else if (place === "bay") {
          c = cf.c;
          if (L > Lc || R > cs.radius_m) notes.push(`${b.key} is bigger than the bay it sits in (${p.name} in ${carrier.part.name}): the bay wants stretching.`);
        } else if (place === "hull") {
          const clock = b.clock_deg ?? 0;
          const along = Math.min(1, Math.max(0, b.along ?? 0.5));
          const surface = cs.radius_m + (flat ? 0 : R);
          c = off([-Lc / 2 + along * Lc, surface * Math.sin(rad(clock)), surface * Math.cos(rad(clock))]);
          roll = clock + (b.turn_deg ?? 0);
        } else {
          // Named ports first: a part with none takes the first port neither named nor already taken.
          const taken = new Set([...r.parts.filter((x) => x !== b && x.on === b.on && x.place === "port" && x.point).map((x) => x.point), ...placed.filter((x) => x.built.on === b.on && x.point).map((x) => x.point)]);
          const pt = carrier.part.points.find((x) => x.place === "port" && (b.point ? x.id === b.point : !taken.has(x.id)));
          if (!pt) {
            notes.push(`${b.key} wants ${b.point ? `the port ${b.point}` : "a free port"} on ${carrier.part.name}, which has none, so it is left out.`);
            continue;
          }
          point = pt.id;
          const base = partToBuild(carrier, pt.at);
          const out = mv(cf.m, pt.facing);
          if (b.across && !flat) {
            const lf = pt.facing;
            const fl = Math.hypot(lf[0], lf[1], lf[2]) || 1;
            const z = [lf[0] / fl, lf[1] / fl, lf[2] / fl];
            const x = Math.abs(z[1]!) > 0.9 ? [0, 0, 1] : [0, 1, 0];
            m = mm(cf.m, [...x, ...cross(z, x), ...z] as Axes);
            c = [base[0] + out[0] * R, base[1] + out[1] * R, base[2] + out[2] * R];
          } else if (flat) {
            // A wing or dish at a port reaches straight out along the port's facing from where it meets it.
            m = mm(mm(cf.m, facingAxes(pt.facing)), [0, -1, 0, 1, 0, 0, 0, 0, 1]);
            c = base;
            roll = 90;
          } else {
            m = mm(cf.m, facingAxes(pt.facing));
            c = [base[0] + (out[0] * L) / 2, base[1] + (out[1] * L) / 2, base[2] + (out[2] * L) / 2];
          }
        }
      }
      if (place !== "hull" && b.turn_deg) m = mm(m, aboutAxis(b.turn_deg));
      if (b.flip) m = mm(m, END_FOR_END);
      const sq = isSquare(m);
      at = { key: b.key, part: p, x0: sq ? c[0] - L / 2 : c[0] - backX(p, m, roll), y: c[1], z: c[2], roll_deg: roll, built: b, c, m, ...(point ? { point } : {}) };
    }
    placed.push(at);
    byKey.set(b.key, at);
  }
  const min = Math.min(0, ...placed.map((q) => q.x0));
  for (const q of placed) {
    q.x0 -= min;
    if (q.c) q.c = [q.c[0] - min, q.c[1], q.c[2]];
  }
  return { placed, notes };
}

/** The placed parts as the designer's pieces, so `shipViews`, `shipMesh` and the call-outs draw a build as any ship.
 * A lathe's profile becomes one body per step; a panel reaches out from its root at its clock; a dish is a short body. */
export function buildPieces(placed: readonly PlacedPart[]): Piece[] {
  const out: Piece[] = [];
  for (const q of placed) {
    const s = q.part.shape;
    const system = SYSTEM_OF[q.part.kind];
    const label = q.part.name;
    if (!isSquare(q.m)) {
      out.push(...turnedPieces(q, system, label));
      continue;
    }
    if (s.hint === "panel") {
      // A panel's span across, from the surface outward (the palette gives it, or twice its radius as a stand-in).
      const span = s.span_m ?? Math.max(4 * s.radius_m, s.length_m);
      // Its plane turned so it reaches straight out along its clock: Piece.roll_deg puts the span along
      // (cos roll, -sin roll) in (y, z), and outward at clock c is (sin c, cos c), so roll = c - 90.
      out.push({ system, shape: "panel", x0: q.x0, x1: q.x0 + s.length_m, r0: s.radius_m, r1: s.radius_m, y: q.y, z: q.z, span, sweep: s.sweep_m ?? 0, roll_deg: q.roll_deg - 90, label, part: q.key, member: q.key });
      continue;
    }
    const prof = s.hint === "lathe" && s.profile && s.profile.length > 1 ? s.profile : [[0, 1], [1, 1]] as [number, number][];
    for (let i = 1; i < prof.length; i++) {
      const [a, ra] = prof[i - 1]!;
      const [b, rb] = prof[i]!;
      if (b <= a) continue;
      out.push({ system, shape: "body", x0: q.x0 + a * s.length_m, x1: q.x0 + b * s.length_m, r0: ra * s.radius_m, r1: rb * s.radius_m, y: q.y, z: q.z, label, part: q.key, member: q.key });
    }
  }
  return out;
}

/** The nearest of the build's axes to a direction: which (0 x, 1 y, 2 z) and which way. */
function nearestAxis(v: readonly number[]): { k: 0 | 1 | 2; sign: 1 | -1 } {
  const a = v.map(Math.abs);
  const k = (a[0]! >= a[1]! && a[0]! >= a[2]! ? 0 : a[1]! >= a[2]! ? 1 : 2) as 0 | 1 | 2;
  return { k, sign: v[k]! < 0 ? -1 : 1 };
}

/** A turned part's pieces (at a port, flipped, or on a turned carrier). Ports face along the build's axes, so a turned
 * body lies along x, y or z: along x it is an ordinary body; along y or z it is a body on that axis (`axis`), which the
 * plans draw at its length in the view that sees it side on and as its round end in the other. A panel keeps its
 * root line and its reach, whichever of them lies along x. */
function turnedPieces(q: PlacedPart, system: SystemKind, label: string): Piece[] {
  const s = q.part.shape;
  const { c, m } = frameOf(q);
  const along = [m[0], m[1], m[2]];
  const out: Piece[] = [];
  if (s.hint === "panel") {
    const span = s.span_m ?? Math.max(4 * s.radius_m, s.length_m);
    const a = rad(q.roll_deg);
    const reach = mv(m, [0, Math.sin(a), Math.cos(a)]);
    const L = s.length_m;
    const la = nearestAxis(along);
    const ra = nearestAxis(reach);
    const base = { system, shape: "panel" as const, r0: s.radius_m, r1: s.radius_m, sweep: 0, label, part: q.key, member: q.key };
    // roll puts the span along (cos roll, -sin roll) in (y, z).
    const rollOf = (d: readonly number[]) => (Math.atan2(-d[2]!, d[1]!) * 180) / Math.PI;
    if (la.k === 0) out.push({ ...base, x0: c[0] - L / 2, x1: c[0] + L / 2, y: c[1], z: c[2], span, roll_deg: rollOf(reach) });
    else if (ra.k === 0) {
      const x1 = c[0] + ra.sign * span;
      out.push({ ...base, x0: Math.min(c[0], x1), x1: Math.max(c[0], x1), y: c[1] - (along[1]! * L) / 2, z: c[2] - (along[2]! * L) / 2, span: L, roll_deg: rollOf(along) });
    } else {
      // Face on to x: seen edge on along the ship, a thin strip.
      const t = Math.max(0.05, 0.02 * L);
      out.push({ ...base, x0: c[0] - t, x1: c[0] + t, y: c[1], z: c[2], span, roll_deg: rollOf(reach) });
    }
    return out;
  }
  const prof = s.hint === "lathe" && s.profile && s.profile.length > 1 ? s.profile : ([[0, 1], [1, 1]] as [number, number][]);
  const ax = nearestAxis(along);
  const L = s.length_m;
  for (let i = 1; i < prof.length; i++) {
    const [f0, ra] = prof[i - 1]!;
    const [f1, rb] = prof[i]!;
    if (f1 <= f0) continue;
    // Each step's ends along the part's own axis, from its centre.
    const e0 = mv(m, [(f0 - 0.5) * L, 0, 0]);
    const e1 = mv(m, [(f1 - 0.5) * L, 0, 0]);
    const r0 = ra * s.radius_m;
    const r1 = rb * s.radius_m;
    if (ax.k === 0) {
      const [lo, hi, rlo, rhi] = c[0] + e0[0] <= c[0] + e1[0] ? [c[0] + e0[0], c[0] + e1[0], r0, r1] : [c[0] + e1[0], c[0] + e0[0], r1, r0];
      out.push({ system, shape: "body", x0: lo, x1: hi, r0: rlo, r1: rhi, y: c[1], z: c[2], label, part: q.key, member: q.key });
    } else {
      const rm = Math.max(r0, r1);
      const k = ax.k;
      out.push({ system, shape: "body", x0: c[0] - rm, x1: c[0] + rm, r0, r1, y: c[1], z: c[2], axis: k === 1 ? "y" : "z", a0: c[k] + e0[k]!, a1: c[k] + e1[k]!, label, part: q.key, member: q.key });
    }
  }
  return out;
}

/** Connection points not yet taken: the free front and back of each part on the axis line it sits on, and its hull for
 * radial parts (offered at four clocks, plus where its own hull points are). Bay mouths with nothing inside. */
export function freePoints(r: BuildRecipe, placed: readonly PlacedPart[], o: { sym?: number } = {}): FreePoint[] {
  const out: FreePoint[] = [];
  // Copies round the hull (the mock-up's "Clip on x2 to x4"): fewer starting clocks, since each drop places them all.
  const sym = Math.max(1, Math.min(4, Math.round(o.sym ?? 1)));
  const clocks = sym === 1 ? [0, 90, 180, 270] : sym === 2 ? [0, 90] : sym === 3 ? [0, 60] : [0, 45];
  for (const q of placed) {
    const s = q.part.shape;
    const used = (place: BuildPlace) => r.parts.some((b) => b.on === q.key && (b.place ?? "front") === place);
    // Where a point of the part's own (x from its stern) sits in the build: the plain sum for a part along x, else by
    // its frame.
    const sq = isSquare(q.m);
    const w = (x: number, y: number, z: number): [number, number, number] => (sq ? [q.x0 + x, q.y + y, q.z + z] : partToBuild(q, [x, y, z]));
    const d = (v: readonly number[]): [number, number, number] => (sq ? [v[0]!, v[1]!, v[2]!] : unit(mv(q.m!, v)));
    for (const c of q.part.points) {
      // The end a part was joined by: its stern when it went in front or at a port, its nose when behind; the other way
      // flipped.
      // A part at a side port stands out from it by its stern, like a part in front.
      const pl = q.built.place;
      const joined = !q.built.on || (pl !== "front" && pl !== "behind" && pl !== "port") ? null : (pl === "front" || pl === "port") !== (q.built.flip === true) ? "behind" : "front";
      if (c.place === "front" && !used("front") && joined !== "front") {
        out.push({ key: q.key, place: "front", at: w(s.length_m, 0, 0), size_m: c.size_m, facing: d([1, 0, 0]), lines: [...c.lines], label: `In front of ${q.part.name}` });
        // Nose to nose (a CSM docked to its lander): offered at crew parts' free fronts.
        if (q.part.kind === "habitat" || q.part.kind === "node") out.push({ key: q.key, place: "front", flip: true, at: w(s.length_m, 0, 0), size_m: c.size_m, label: `Nose to nose with ${q.part.name}` });
      }
      if (c.place === "behind" && !used("behind") && joined !== "behind") out.push({ key: q.key, place: "behind", at: w(0, 0, 0), size_m: c.size_m, facing: d([-1, 0, 0]), lines: [...c.lines], label: `Behind ${q.part.name}` });
      if (c.place === "bay" && !used("bay")) out.push({ key: q.key, place: "bay", at: w(s.length_m / 2, 0, 0), size_m: c.size_m, label: `Inside ${q.part.name}` });
      if (c.place === "port" && !placed.some((p) => p.built.on === q.key && p.point === c.id))
        out.push({ key: q.key, place: "port", point: c.id, at: sq ? [q.x0 + c.at[0], q.y + c.at[1], q.z + c.at[2]] : partToBuild(q, c.at), size_m: c.size_m, facing: d(c.facing), lines: [...c.lines], label: `At ${q.part.name}'s ${c.id.replace(/(\d+)$/, " $1")}` });
    }
    // An engine's only point is its top; an engine at the root has its top free.
    if (q.part.kind === "engine" && !q.built.on && !used("front")) out.push({ key: q.key, place: "front", at: w(s.length_m, 0, 0), size_m: q.part.points[0]?.size_m ?? 2 * s.radius_m, label: `In front of ${q.part.name}` });
    if (s.hint === "lathe" || s.hint === "truss" || s.hint === "box") {
      // More stations along a longer part, as the mock-up offers them.
      const alongs = s.length_m > 9 ? [0.2, 0.5, 0.8] : s.length_m > 3 ? [0.3, 0.7] : [0.5];
      for (const along of alongs)
        for (const clock of clocks) {
          const taken = r.parts.some((b) => b.on === q.key && b.place === "hull" && Math.abs((((b.clock_deg ?? 0) - clock + 540) % 360) - 180) > 150 && Math.abs((b.along ?? 0.5) - along) < 0.12);
          if (taken) continue;
          out.push({ key: q.key, place: "hull", at: w(along * s.length_m, s.radius_m * Math.sin(rad(clock)), s.radius_m * Math.cos(rad(clock))), size_m: 0.8, along, clock_deg: clock, label: `On ${q.part.name}'s hull, ${clockWords(clock)}, ${Math.round(along * 100)}% along` });
        }
    }
  }
  // Points clip only where nothing sits already: a front on the axis taken by the stern of another part is not free.
  return out;
}

/** A build's free ports as construct facts, for keeping the build (and for a station's assembly on a date): each free
 * front, behind or side port is `port.<id>.place`, `.size_m`, `.lines`, and where it is, `.at_m` (metres in the build's
 * frame: x from the stern forward, y to starboard, z up) and `.facing` (a unit vector out of the port), and `.part` (the
 * placed part it is on). The id is the part's key and its point's id. Place is front or behind for a port on the ship's
 * own axis facing along it, otherwise hull, with `.station.along_m` and `.clock_deg` for pictures that read those.
 * Hull clip-on stations, bays and joints that pass only power (truss ends) are not docking ports and are not written. Nothing here is checked for reach or attitude:
 * a docking reads these with the ships' own attitudes. */
export function portFacts(r: BuildRecipe, placed: readonly PlacedPart[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4 + 0;
  for (const f of freePoints(r, placed)) {
    if (f.flip || !f.facing || (f.place !== "front" && f.place !== "behind" && f.place !== "port")) continue;
    if (!(f.lines ?? []).some((l) => l !== "power")) continue;
    const id = `${f.key}-${f.point ?? f.place}`.toLowerCase().replace(/[^a-z0-9_-]/g, "_");
    const [fx, fy, fz] = f.facing;
    const onAxis = Math.abs(f.at[1]) < 1e-6 && Math.abs(f.at[2]) < 1e-6;
    const place = onAxis && fx > 0.999 ? "front" : onAxis && fx < -0.999 ? "behind" : "hull";
    const k = `port.${id}.`;
    out[k + "place"] = place;
    out[k + "size_m"] = r4(f.size_m);
    out[k + "lines"] = [...(f.lines ?? [])].sort();
    out[k + "at_m"] = f.at.map(r4);
    out[k + "facing"] = [fx, fy, fz].map(r4);
    out[k + "part"] = f.key;
    if (place === "hull") {
      out[k + "station.along_m"] = r4(f.at[0]);
      out[k + "station.clock_deg"] = r4((((Math.atan2(f.at[1], f.at[2]) * 180) / Math.PI) + 360) % 360);
    }
  }
  return out;
}

function clockWords(c: number): string {
  const n = ((c % 360) + 360) % 360;
  return n < 45 || n >= 315 ? "on top" : n < 135 ? "to the right" : n < 225 ? "underneath" : "to the left";
}

/** What the parts carry, summed: a ledger, never a judgement. Figures a part does not give are named, not guessed. */
export interface BuildTotals {
  /** Tonnes of everything but propellant: each part's dry or own mass. */
  dry_t: number;
  /** Tonnes of propellant: stages' own loads, and tanks' room times the sheet's density for what they hold. */
  propellant_t: number;
  /** Room in tanks by what they hold, m3. */
  tank_m3: Record<string, number>;
  habitat_m3: number;
  cargo_m3: number;
  radiator_m2: number;
  solar_m2: number;
  electric_w: number;
  thrust_n: number;
  /** Thrust-weighted exhaust speed of the engines, km/s. */
  exhaust_km_s: number;
  /** Drives whose figures are a tech advance's, read at the setting's level by the kernel. */
  advances: string[];
  length_m: number;
  across_m: number;
  /** What the sum could not count, in words. */
  missing: string[];
  /** Parts with no mass yet, when nothing carried over stands in for them: the build's masses, and so its delta-v and
   * push, are not known (said as "needs part masses", never a number from a missing mass). */
  unmassed: string[];
  /** Where each part's mass came from, in words, by placed key (CM14c part 3: the app can say why a part weighs what
   * it does). A part with no mass has no entry. */
  mass_from: Record<string, string>;
  /** Outer area of the crew rooms (habitat parts), m2: what shielding covers. */
  crew_area_m2: number;
  /** Shielding mass, t, and how it was worked out. */
  shield_t: number;
  shield_said: string;
}

const kg = (p: Part): number | undefined => {
  const f = p.figures;
  if (f.dry_t) return f.dry_t.v * 1e3;
  if (f.mass_t) return f.mass_t.v * 1e3;
  if (f.mass_kg) return f.mass_kg.v;
  return undefined;
};

/** Density of a fuel as stored, from its parts by mass (the sheet's), or undefined if the sheet cannot size it. */
export function fuelDensity(store: Propellants, fuel: string): number | undefined {
  const parts = store[fuel];
  if (!parts?.length) return undefined;
  const specific = parts.reduce((a, x) => a + x.share / x.kg_m3, 0);
  return specific > 0 ? 1 / specific : undefined;
}

/** The kind's mass row and the part's figure it multiplies, when the part has both. */
const kindRow = (rows: readonly KindMass[], p: Part): [KindMass, number] | null => {
  const row = rows.find((x) => x.kind === p.kind);
  const per = row ? p.figures[row.per]?.v : undefined;
  return row && per !== undefined && per > 0 ? [row, per] : null;
};

const massWords = (kg: number): string => (kg >= 1e3 ? `${Math.round(kg / 100) / 10} t` : `${Math.round(kg)} kg`);

/** A figure's mass in words: the figure's own source and why. */
const massSaid = (p: Part): string => {
  const f = p.figures.dry_t ?? p.figures.mass_t ?? p.figures.mass_kg;
  return f ? `${f.unit === "kg" ? "" : "dry "}mass from ${f.src}${f.why ? ` (${f.why})` : ""}${f.check === "unverified" ? ", not yet checked against the source" : ""}` : "";
};

export function buildTotals(r: BuildRecipe, placed: readonly PlacedPart[], store: Propellants, walls: Readonly<Record<string, TankWall>> = {}, byKind: readonly KindMass[] = [], truss: TrussMass | null = null): BuildTotals {
  const t: BuildTotals = { dry_t: 0, propellant_t: 0, tank_m3: {}, habitat_m3: 0, cargo_m3: 0, radiator_m2: 0, solar_m2: 0, electric_w: 0, thrust_n: 0, exhaust_km_s: 0, advances: [], length_m: 0, across_m: 0, missing: [], unmassed: [], mass_from: {}, crew_area_m2: 0, shield_t: 0, shield_said: "" };
  const fuel0 = r.fuels?.[0] ?? "propellant";
  let thrustV = 0;
  const noMass: string[] = [];
  // A build opened from a catalogue record carries the record's structure, which stands in for the masses worked out
  // here (walls, kind rows), so they are said but not counted twice.
  const carried = r.structure_t ? "; inside the structure carried over from the catalogue record, so not counted again" : "";
  for (const q of placed) {
    const p = q.part;
    const f = p.figures;
    const m = kg(p);
    const wk = wallKey(q);
    const wall = wk ? walls[wk] : undefined;
    const within = q.built.mass_in ? placed.find((x) => x.key === q.built.mass_in) : undefined;
    if (within && kg(within.part) !== undefined) {
      t.mass_from[q.key] = `inside ${within.part.name}'s dry mass, which counts it, so not counted again`;
    } else if (m !== undefined) {
      t.dry_t += m / 1e3;
      t.mass_from[q.key] = `${massWords(m)}, ${massSaid(p)}`;
    } else if (wall) {
      if (!r.structure_t) t.dry_t += wall.kg / 1e3;
      t.mass_from[q.key] = `${massWords(wall.kg)}, ${wall.said}${carried}`;
    } else if (kindRow(byKind, p)) {
      const [row, per] = kindRow(byKind, p)!;
      const k = row.v * per;
      if (!r.structure_t) t.dry_t += k / 1e3;
      t.mass_from[q.key] = `${massWords(k)}, by its kind: ${row.why} (${Math.round(row.v * 10) / 10} ${row.unit} from ${row.src}${row.check === "unverified" ? ", not yet checked against the source" : ""})${carried}`;
    } else if (truss && truss.kinds.includes(p.kind)) {
      const k = truss.kg_m3 * Math.PI * p.shape.radius_m ** 2 * p.shape.length_m;
      if (!r.structure_t) t.dry_t += k / 1e3;
      t.mass_from[q.key] = `${massWords(k)}, ${truss.said}${carried}`;
    } else noMass.push(p.name);
    if (f.propellant_t) t.propellant_t += f.propellant_t.v;
    const vol = f.volume_m3?.v ?? 0;
    if (p.kind === "tank") {
      const fuel = q.built.fuel ?? fuel0;
      t.tank_m3[fuel] = (t.tank_m3[fuel] ?? 0) + vol;
      const rho = fuelDensity(store, fuel);
      if (rho !== undefined) t.propellant_t += (vol * rho) / 1e3;
      else t.missing.push(`${p.name} holds ${fuel}, which the data sheet cannot size, so its load is not counted.`);
    }
    if (p.kind === "habitat") {
      t.habitat_m3 += vol;
      t.crew_area_m2 += shapeArea(p.shape);
    }
    if (p.kind === "pod") t.cargo_m3 += vol;
    if (p.kind === "radiator") t.radiator_m2 += f.area_m2?.v ?? 0;
    if (p.kind === "solar") t.solar_m2 += f.area_m2?.v ?? 0;
    t.electric_w += f.electric_w?.v ?? f.electric_w_at_1_au?.v ?? 0;
    if (p.kind === "engine") {
      if (q.built.drive) {
        t.thrust_n += q.built.drive.thrust_n;
        thrustV += q.built.drive.thrust_n * q.built.drive.exhaust_km_s;
        t.missing.push(`${p.name}: its push and exhaust speed are the ${q.built.drive.src}'s, until the drive's own figures are read.`);
      } else if (p.advance) t.advances.push(p.advance);
      else if (f.thrust_n && f.exhaust_km_s) {
        t.thrust_n += f.thrust_n.v;
        thrustV += f.thrust_n.v * f.exhaust_km_s.v;
      } else t.missing.push(`${p.name} gives no thrust in its record, so it adds none.`);
    }
  }
  t.exhaust_km_s = t.thrust_n > 0 ? thrustV / t.thrust_n : 0;
  if (r.structure_t) {
    t.dry_t += r.structure_t;
    t.missing.push(`${r.structure_t >= 10 ? Math.round(r.structure_t) : Math.round(r.structure_t * 10) / 10} t of structure is carried over from the catalogue record it was opened from, until the parts' own masses are read.`);
  }
  // Shielding: areal mass times the area it covers, nothing more (10 kg/m2 is 1 g/cm2). It wraps every crew room's
  // whole outer shell, ends included, so a room clipped to another errs heavy.
  if ((r.shield_g_cm2 ?? 0) > 0) {
    const g = r.shield_g_cm2!;
    t.shield_t = (g * 10 * t.crew_area_m2) / 1e3;
    t.dry_t += t.shield_t;
    t.shield_said = t.crew_area_m2 > 0
      ? `${massWords(t.shield_t * 1e3)} of shielding: ${sayNumber(g, 3, { upTo: 1 })} g/cm2 (aluminium-equivalent) over the crew rooms' ${sayNumber(t.crew_area_m2, 3, { decimals: 0 })} m2 of outer shell`
      : "No crew rooms to shield yet.";
  }
  if (noMass.length && !r.structure_t) t.unmassed = [...new Set(noMass)];
  if (noMass.length && !r.structure_t) t.missing.push(`No mass given for ${[...new Set(noMass)].join(", ")}: counted as nothing until their masses are read (a tank's wall comes from the thin-wall block once its material and pressure are known).`);
  if (t.advances.length) t.missing.push(`${[...new Set(t.advances)].join(", ")}: the drive's figures are the tech advance's at the setting's level, which this sum does not read yet.`);
  const bodies = buildPieces(placed);
  t.length_m = Math.max(0, ...bodies.map((b) => b.x1));
  // A body lying across the axis (a part at a side port) reaches from the axis to its far end, plus its radius there.
  const reach = (b: (typeof bodies)[number]): number => {
    if (b.axis && b.a0 !== undefined && b.a1 !== undefined) {
      const other = b.axis === "y" ? b.z : b.y;
      // Its rim at each end: out along the axis it lies on, and its radius sideways off the ship's own axis.
      return Math.max(Math.hypot(b.a0, Math.abs(other) + b.r0), Math.hypot(b.a1, Math.abs(other) + b.r1));
    }
    return Math.hypot(b.y, b.z) + (b.shape === "panel" ? Math.abs(b.span ?? 0) : Math.max(b.r0, b.r1));
  };
  t.across_m = Math.max(0, ...bodies.map((b) => 2 * reach(b)));
  return t;
}

/** The build as a ship record the kernel reads (NAV's ship): masses from the totals, acceleration from the thrust. */
export function buildRecord(r: BuildRecipe, t: BuildTotals): DesignShip {
  const dry = t.dry_t + (r.cargo_t ?? 0);
  const wet = dry + t.propellant_t;
  const accel = wet > 0 ? t.thrust_n / (wet * 1e3 * constant("g0")) : 0;
  return {
    name: r.name,
    accel_g: accel,
    sustained: false,
    exhaust_km_s: t.exhaust_km_s,
    wet_t: Math.max(wet, 1e-3),
    dry_t: Math.max(dry, 1e-3),
    ...(r.fuels?.length ? { fuels: r.fuels } : {}),
    ...(r.crew !== undefined ? { crew: r.crew } : {}),
    ...(r.cargo_t !== undefined ? { cargo_t: r.cargo_t } : {}),
    ...((r.shield_g_cm2 ?? 0) > 0 ? { shield_g_cm2: r.shield_g_cm2 } : {}),
  };
}

/** The build laid out as a designer layout, so the plans, call-outs and 3D model draw it. */
export function buildLayout(r: BuildRecipe, palette: PartsPalette, store: Propellants, rules: DesignRules, walls: Readonly<Record<string, TankWall>> = {}, truss: TrussMass | null = null): ShipLayout & { totals: BuildTotals; placed: PlacedPart[]; record: DesignShip } {
  const { placed, notes } = placeBuild(r, palette);
  const totals = buildTotals(r, placed, store, walls, palette.mass_by_kind ?? [], truss);
  const record = buildRecord(r, totals);
  const pieces = buildPieces(placed);
  return { name: r.name, style: "built", seed: 0, pieces, length_m: totals.length_m, across_m: totals.across_m, needs: needsOf(record, store, rules), notes: [...notes, ...totals.missing], totals, placed, record };
}

/** One budget bar: what the plan needs, what is built, and what is left (negative when the build overshoots: steer, never stop). */
export interface Budget {
  id: string;
  label: string;
  unit: string;
  need: number;
  built: number;
  left: number;
}

/** Build to a plan: the plan's needs (the designer's own needsOf, from the record) beside what is built. */
export function budgets(plan: DesignShip, t: BuildTotals, store: Propellants, rules: DesignRules): Budget[] {
  const n = needsOf(plan, store, rules);
  const out: Budget[] = [];
  const add = (id: string, label: string, unit: string, need: number, built: number) => out.push({ id, label, unit, need, built, left: need - built });
  // Tank room as one bar: the plan's needs are by what each holds (the sheet's names), the build's by fuel.
  const need = n.tanks.reduce((a, k) => a + k.volume_m3, 0);
  if (need > 0) add("tanks", `Tanks (${n.tanks.map((k) => k.name).join(", ")})`, "m3", need, Object.values(t.tank_m3).reduce((a, v) => a + v, 0));
  if (n.crew_m3 > 0) add("habitat", "Room for the crew", "m3", n.crew_m3, t.habitat_m3);
  if (n.cargo_m3 > 0) add("cargo", "Cargo room", "m3", n.cargo_m3, t.cargo_m3);
  if (n.radiator_m2 > 0) add("radiator", "Radiators", "m2", n.radiator_m2, t.radiator_m2);
  add("thrust", "Thrust", "N", n.drive.thrust_n, t.thrust_n);
  return out;
}

const GENERIC: Partial<Record<SystemKind, PartKind>> = { tanks: "tank", crew: "habitat", cargo: "pod", radiators: "radiator", wings: "solar", sensors: "dish", spine: "truss", bay: "bay" };

/** Open a ship the old generator laid out as parts (convert on open, coordinator 27 Nov 11:50): each body or panel
 * becomes the generic palette part of its kind at its own size, clipped in a line along the axis, with the rest on the
 * hull where they sat; the drive is the tech part for its fuel where one fits, or the generic chemical drive. What has
 * no part yet (shields, legs, chutes, scoops, plumes) is named. Saved, it never needs the generator again. */
export function fromLayout(l: ShipLayout, ship: DesignShip, palette: PartsPalette): { recipe: BuildRecipe; notes: string[] } {
  const notes: string[] = [];
  const parts: BuiltPart[] = [];
  const pick = (kind: PartKind) => palette.parts.find((p) => p.kind === kind && p.year === undefined && !p.advance);
  const fuel = ship.fuels?.[0];
  const drivePart = palette.parts.find((p) => p.kind === "engine" && p.advance && fuel && driveFor(fuel) === p.advance) ?? palette.parts.find((p) => p.advance === "chemical-rocket");
  const axial = l.pieces.filter((p) => p.shape === "body" && Math.hypot(p.y, p.z) < 1e-6 && p.system !== "plume").sort((a, b) => a.x0 - b.x0);
  const skipped = new Set<string>();
  let n = 0;
  const keyOf = new Map<Piece, string>();
  let last: string | undefined;
  for (const p of axial) {
    const kind = p.system === "drive" ? "engine" : GENERIC[p.system];
    const part = kind === "engine" ? drivePart : kind ? pick(kind) : undefined;
    if (!part) {
      skipped.add(p.system);
      continue;
    }
    const key = `p${++n}`;
    const drive = kind === "engine" && !part.figures.thrust_n ? { drive: { thrust_n: ship.accel_g * ship.wet_t * 1e3 * constant("g0"), exhaust_km_s: ship.exhaust_km_s, src: `catalogue ship ${ship.name}` } } : {};
    // A part that comes in fixed sizes keeps its own; a shape takes the size the old layout gave it.
    const size = part.scale.law === "fixed" ? {} : { length_m: Math.max(0.1, p.x1 - p.x0), radius_m: Math.max(0.05, Math.max(p.r0, p.r1)) };
    parts.push({ key, part: part.id, ...size, ...(last ? { on: last, place: "front" as const } : {}), ...drive });
    keyOf.set(p, key);
    last = key;
  }
  const carrierAt = (x: number) => axial.find((a) => keyOf.has(a) && a.x0 <= x && x <= a.x1) ?? axial.find((a) => keyOf.has(a));
  for (const p of l.pieces) {
    if (axial.includes(p) || p.system === "plume") continue;
    const kind = GENERIC[p.system];
    const part = kind ? pick(kind) : undefined;
    const mid = (p.x0 + p.x1) / 2;
    const c = carrierAt(mid);
    if (!part || !c) {
      skipped.add(p.system);
      continue;
    }
    const clock = p.shape === "panel" ? ((p.span ?? 1) >= 0 ? 90 : 270) : (Math.atan2(p.y, p.z) * 180) / Math.PI;
    const size = part.scale.law === "fixed" ? {} : { length_m: Math.max(0.1, p.x1 - p.x0), radius_m: Math.max(0.05, p.shape === "panel" ? part.shape.radius_m : Math.max(p.r0, p.r1)) };
    parts.push({ key: `p${++n}`, part: part.id, ...size, on: keyOf.get(c)!, place: "hull", along: (mid - c.x0) / Math.max(c.x1 - c.x0, 1e-6), clock_deg: Math.round(((clock % 360) + 360) % 360) });
  }
  if (skipped.size) notes.push(`No palette part yet for ${[...skipped].join(", ")}, so ${skipped.size > 1 ? "they are" : "it is"} left out of the build.`);
  return { recipe: { format: "sse.build/1", name: ship.name, parts, structure_t: Math.max(0, ship.dry_t - (ship.cargo_t ?? 0)), ...(ship.fuels ? { fuels: [...ship.fuels] } : {}), ...(ship.crew !== undefined ? { crew: ship.crew } : {}), ...(ship.cargo_t !== undefined ? { cargo_t: ship.cargo_t } : {}), plan: ship }, notes };
}

/** The tech advance whose drive burns a base-nav fuel, as the palette's tech parts are named. */
function driveFor(fuel: string): string | undefined {
  if (fuel === "hydrogen") return "nuclear-thermal";
  if (fuel.includes("fusion") || fuel === "deuterium" || fuel === "helium-3") return "fusion-torch";
  if (fuel === "xenon") return "ion-thruster";
  return undefined;
}
