// What the 3D view draws, from either scene: bodies with a parent and a
// distance from it (metres, f64), never a flattened system-wide position.
// The view shows one frame at a time (rendering rule 2): a centre body and
// the bodies that orbit it, at log-scaled display distances.
import { isCloudBody, KM_PER_AU, STRETCHED_E, constant, fact, orbitWay, parentOf, primaryOf, subjectName, type LightLeft, type Mark, type PlayerScene, type PlayerSubject, type SceneSubject, type SystemScene } from "../../../ui-contract/src/index.ts";
import type { FrameNode } from "../../../renderer/src/index.ts";
import type { SmallSample } from "./small-sample.ts";
import type { SmallShape } from "../../../ui-contract/src/index.ts";

export interface Body3D {
  id: string;
  parent: string | null;
  name: string;
  /** A star (the primary or a companion): drawn by its own light, never lit as a world or given a world's picture. */
  star?: boolean;
  /** No body at all: a place between the stars, for a craft there to be stood beside. Nothing is drawn at it. */
  open?: true;
  /** Distance from the parent, metres; null when the audience does not have it. */
  a_m: number | null;
  /** Phase angle, degrees; `phase_known` false when it is spread for display (players are not given phases). */
  phase_deg: number;
  phase_known: boolean;
  /** Its period (seconds) and the clock time its phase is for (seconds since the campaign's epoch), when the kernel gave them: the picture runs it on between answers (CLK1). */
  period_s?: number;
  phase_at_s?: number;
  /** The clock time it is drawn at, when the picture has run it on from `phase_at_s`. */
  drawn_at_s?: number;
  mark: Mark | null;
  /** Set loose by its star and on its way out (a look ahead): `a_m` is where it is, so no orbit is drawn for it and the frame's scale does not follow it. */
  leaving?: boolean;
  /** The body's radius, metres, for Real scale; null or absent when the audience does not have it. */
  radius_m?: number | null;
  /** Its surface temperature, kelvin (a star's own), for True's infrared; null or absent when not known. */
  t_k?: number | null;
  /** A star: what its own air lets out of its glow, where that is not all of it. */
  light_left?: LightLeft;
  /** Its own output, W (a star's luminosity), and its Bond albedo, when on record: what the light model is given (LN2). */
  luminosity_w?: number;
  bond_albedo?: number;
  /** Its rings (a belt whose host is this world), edges from its centre in metres; tau and albedo when known. */
  rings?: Ring3D[];
  /** Its axial tilt, radians, when known: the rings lie in its equator. */
  tilt_rad?: number;
  /** Its own axes at the drawn time where it has a spin model (RW17 part 3): x toward longitude 0, z its north pole. */
  axes?: [[number, number, number], [number, number, number]];
  /** Its mass, kg, when known: the kernel places its ring's gaps, edges and waves from it and its moons (ring-read.ts). */
  mass_kg?: number;
  /** The world's J2, when on record (moves its rings' resonances). */
  j2?: number;
  /** Its ring, whole, as the kernel worked it out (ring-read.ts, `ring_structure`), once read; True draws it instead of `rings`. */
  ring_kernel?: import("../../../renderer/src/index.ts").KernelRing;
  /** A belt member the kernel resolved for True (small-sample.ts): drawn in its own shape, with its coma and tails when active. */
  small?: SmallSample;
  /** Out of a belt or the far cloud: its orbit may be thousands of times the worlds', so the frame is not made to fit it. */
  passing?: true;
  /** RW16a: a scene body below the round size, drawn as its own lump (kernel `small_shape`, ui-contract small-shape.ts). */
  figure?: SmallShape;
  /** Its long, stretched orbit as it lies round its parent (`stretchedPath`): it is drawn there, not on a circle. */
  path?: StretchedPath;
  /** What an icy body gives off and how it looks at the drawn time (kernel `comet_light`, comet-read.ts). */
  comet?: import("../../../renderer/src/index.ts").CometLight;
  /** Where the kernel places it from its parent's centre (metres, the system's frame), when placed by date: shadows in True. */
  r_m?: [number, number, number];
  /** Its velocity from its parent (m/s, the same frame), when placed by date: a shadow's caster is read where the light passed it. */
  v_m_s?: [number, number, number];
}

/** A world's star as it lights it (renderer hot-glow.ts `Daylight`): its temperature and size, and how far off it is through the world's parents. */
export function daylightAt(bodies: readonly Body3D[], b: Body3D): { t_k: number; r_m: number; d_m: number } | null {
  const st = bodies.find((x) => x.parent === null);
  let top = b;
  while (top.parent !== null && top.parent !== st?.id) {
    const up = bodies.find((x) => x.id === top.parent);
    if (!up) break;
    top = up;
  }
  return st?.t_k && st.radius_m && top.a_m ? { t_k: st.t_k, r_m: st.radius_m, d_m: awayOf(top)! } : null;
}

/**
 * A place between the stars, for craft with no world near them: the picture stands beside them as it does beside craft
 * at a world, with nothing at the middle. Its size only sets the drawing's scale, and is a small world's.
 */
export const openSpace = (id: string): Body3D => ({ id, parent: "between the stars", name: "Between the stars", open: true, a_m: null, phase_deg: 0, phase_known: false, mark: null, radius_m: 1e6 });

type V3 = [number, number, number];
/** An orbit drawn as the ellipse it is: its points round its parent (metres, the system's frame), nearest and farthest. */
export interface StretchedPath {
  points_m: V3[];
  near_m: number;
  far_m: number;
}
const PATH_POINTS = 256;

/**
 * The ellipse through where a body is and how it goes (the kernel's `orbits_at`), with its period to say how hard it is
 * pulled: geometry, no orbit solved here. None for an orbit near enough round, or not placed by date.
 */
export function stretchedPath(r: V3 | undefined, v: V3 | undefined, a_m: number | null, period_s: number | undefined): StretchedPath | null {
  if (!r || !v || !(a_m && a_m > 0) || !(period_s && period_s > 0)) return null;
  const mu = (4 * Math.PI * Math.PI * a_m ** 3) / period_s ** 2;
  const d = Math.hypot(...r);
  // Its speed here is what an orbit of this size has at this distance, so the ellipse goes through where the body stands:
  // one read off two places a minute apart is a little out, and near the star a little moves the whole path.
  const was = Math.hypot(...v);
  const fast = mu * (2 / d - 1 / a_m);
  if (!(d > 0 && was > 0 && fast > 0)) return null;
  v = v.map((c) => (c * Math.sqrt(fast)) / was) as V3;
  const h: V3 = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]];
  const H = Math.hypot(...h);
  if (!(d > 0 && H > 0)) return null;
  const ev: V3 = [(v[1] * h[2] - v[2] * h[1]) / mu - r[0] / d, (v[2] * h[0] - v[0] * h[2]) / mu - r[1] / d, (v[0] * h[1] - v[1] * h[0]) / mu - r[2] / d];
  const e = Math.hypot(...ev);
  if (!(e >= STRETCHED_E && e < 1)) return null;
  const x = ev.map((c) => c / e) as V3;
  const z = h.map((c) => c / H) as V3;
  const y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const b = a_m * Math.sqrt(1 - e * e);
  // Even steps round the ellipse's own circle: closest together where it turns fastest, at its nearest. A new comet's
  // orbit is ten thousand times longer than it is near, so there the steps close up towards the star.
  const points_m = Array.from({ length: PATH_POINTS + 1 }, (_, i): V3 => {
    const u = (2 * i) / PATH_POINTS - 1;
    const E = e < 0.98 ? (2 * Math.PI * i) / PATH_POINTS : Math.PI * u ** 5;
    const [p, q] = [a_m * (Math.cos(E) - e), b * Math.sin(E)];
    return [0, 1, 2].map((k) => p * x[k]! + q * y[k]!) as V3;
  });
  return { points_m, near_m: a_m * (1 - e), far_m: a_m * (1 + e) };
}

/** How far a body is from its parent now: where a stretched orbit has it, else its orbit's size. */
export const awayOf = (b: Body3D): number | null => (b.path && b.r_m ? Math.hypot(...b.r_m) : b.a_m);
const nearOf = (b: Body3D) => b.path?.near_m ?? b.a_m!;
const farOf = (b: Body3D) => b.path?.far_m ?? b.a_m!;
/** The nearest and farthest any of these goes. */
const span = (all: readonly Body3D[]): [number, number] => {
  const worlds = all.filter((b) => !b.passing);
  const placed = worlds.length ? worlds : all;
  return [Math.min(...placed.map(nearOf)), Math.max(...placed.map(farOf))];
};
/** Where a place round the centre is drawn, by a frame's scale of distance. */
const drawnAt = (m: V3, dist: (a: number) => number): V3 => {
  const d = Math.hypot(...m);
  const k = d > 0 ? Math.max(0, dist(d)) / d : 0;
  return [m[0] * k, m[1] * k, m[2] * k];
};
/** Lays the placed bodies out on a frame's scale: each on its circle in its own plane, or where its stretched orbit really has it. */
function lay(centre: Body3D, placed: readonly Body3D[], dist: (a: number) => number): { nodes: FrameNode[]; ring: Map<string, number>; paths: Map<string, V3[]> } {
  const nodes: FrameNode[] = [{ id: centre.id, parent: null, local: [0, 0, 0] }];
  const ring = new Map<string, number>();
  const paths = new Map<string, V3[]>();
  for (const b of placed) {
    // A belt member with a tail stands where it really is too, so its tail lies the way it does.
    if (b.r_m && (b.path || (b.small && b.comet))) {
      ring.set(b.id, dist(farOf(b)));
      if (b.path) paths.set(b.id, b.path.points_m.map((m) => drawnAt(m, dist)));
      nodes.push({ id: b.id, parent: centre.id, local: drawnAt(b.r_m, dist) });
      continue;
    }
    const d = dist(b.a_m!);
    const w = wayOf(b);
    ring.set(b.id, d);
    nodes.push({ id: b.id, parent: centre.id, local: [d * w[0], d * w[1], d * w[2]] });
  }
  return { nodes, ring, paths };
}

/** A resolved belt member as a body round the star, where its orbit puts it now (True only). */
export function fromSmallSample(s: SmallSample, star: string): Body3D {
  return { id: s.address, parent: star, name: s.name, a_m: s.r_m, phase_deg: s.longitude_deg, phase_known: true, mark: null, radius_m: s.radius_m, small: s };
}

export interface Ring3D {
  name: string;
  inner_m: number;
  outer_m: number;
  tau: number | null;
  albedo: number | null;
  /** Its measured range of optical depth, when printed. */
  tau_range?: [number, number];
  /** A ring formation made: its cloud's address (the kernel reads the rest from the run). */
  cloud?: string;
}

export function fromSystemScene(scene: SystemScene, mark: (s: SceneSubject) => Mark): Body3D[] {
  const star = primaryOf(scene);
  return scene.subjects
    .filter((s) => s === star || s.orbit || s.unplaced)
    .map((s) => {
      const rings = scene.subjects.filter((r) => r.ring && r.parent === s.address).map((r) => ({ name: r.label, ...r.ring! }));
      const path = s.leaving ? null : stretchedPath(s.orbit?.r_m, s.orbit?.v_m_s, s.orbit ? s.orbit.a_au * KM_PER_AU * 1000 : null, s.orbit?.period_s);
      return { id: s.address, parent: s === star ? null : (s.parent ?? star?.address ?? null), name: s.label, ...(s.kind === "star" ? { star: true } : {}), a_m: s.orbit ? s.orbit.a_au * KM_PER_AU * 1000 : null, phase_deg: s.orbit?.phase_deg ?? 0, phase_known: !s.orbit?.spread, ...(s.orbit?.r_m ? { r_m: s.orbit.r_m } : {}), ...(s.orbit?.v_m_s ? { v_m_s: s.orbit.v_m_s } : {}), ...(s.orbit?.period_s && s.orbit.at_s !== undefined ? { period_s: s.orbit.period_s, phase_at_s: s.orbit.at_s } : {}), ...(path ? { path } : {}), ...(s.leaving ? { leaving: true } : {}), ...(isCloudBody(s.address) ? { passing: true as const } : {}), mark: mark(s), radius_m: radiusOf(s), t_k: tempOf(s), ...(s.light_left ? { light_left: s.light_left } : {}), ...lightOf(s), ...(rings.length ? { rings } : {}), ...(s.tilt_rad !== undefined ? { tilt_rad: s.tilt_rad } : {}), ...(s.orbit?.axes ? { axes: s.orbit.axes } : {}), ...massOf(s), ...j2Of(s) };
    });
}

/** A subject's mass in kg from its facts (Earth masses for worlds, Sun masses for stars), when known. */
function massOf(s: SceneSubject): { mass_kg?: number } {
  const v = (field: string) => {
    const f = s.facts.find((x) => x.field === field);
    return typeof f?.value === "number" && f.value > 0 ? f.value : null;
  };
  const me = v("mass_earth");
  if (me !== null) return { mass_kg: me * constant("M_earth") };
  const ms = v("mass_sun");
  return ms !== null ? { mass_kg: ms * constant("M_sun") } : {};
}

/** A subject's own luminosity (Sun luminosities on record) and Bond albedo, when known: given to read_light, never worked out here. */
function lightOf(s: SceneSubject): { luminosity_w?: number; bond_albedo?: number } {
  const v = (field: string) => {
    const f = s.facts.find((x) => x.field === field);
    return typeof f?.value === "number" && f.value >= 0 ? f.value : null;
  };
  const l = v("luminosity_sun");
  const a = v("albedo") ?? s.bond_albedo ?? null;
  return { ...(l !== null && l > 0 ? { luminosity_w: l * constant("L_sun") } : {}), ...(a !== null && a <= 1 ? { bond_albedo: a } : {}) };
}

/** A world's J2 (its oblateness in its gravity), when on record. */
function j2Of(s: SceneSubject): { j2?: number } {
  const f = s.facts.find((x) => x.field === "j2");
  return typeof f?.value === "number" && f.value > 0 ? { j2: f.value } : {};
}

/** A subject's surface temperature in kelvin: a star's effective, a world's surface, else its equilibrium. */
function tempOf(s: SceneSubject): number | null {
  for (const field of ["teff_k", "surface_k", "teq_k"]) {
    const f = s.facts.find((x) => x.field === field);
    if (typeof f?.value === "number" && f.value > 0) return f.value;
  }
  return null;
}

/** A subject's radius in metres from its facts (Earth radii for worlds, Sun radii for stars), else null. */
function radiusOf(s: SceneSubject): number | null {
  const v = (field: string) => {
    const f = s.facts.find((x) => x.field === field);
    return typeof f?.value === "number" && f.value > 0 ? f.value : null;
  };
  const re = v("radius_earth");
  if (re !== null) return re * constant("R_earth_mean");
  const rs = v("radius_sun");
  return rs !== null ? rs * constant("R_sun") : null;
}

/** A belt, disc or cloud round the star: drawn flat (a disc) or as a shell all round (a sphere, the Oort cloud). */
export interface Band3D {
  id: string;
  name: string;
  a_in_m: number;
  a_out_m: number;
  shape: "disc" | "sphere";
  /** The star's GM, m³/s², when its mass is known: the belt's members go round at the Kepler rate. */
  gm?: number;
}

export function bandsFromScene(scene: SystemScene): Band3D[] {
  const star = primaryOf(scene);
  const ms = star?.facts.find((x) => x.field === "mass_sun")?.value;
  const gm = typeof ms === "number" && ms > 0 ? constant("G") * ms * constant("M_sun") : undefined;
  return scene.subjects
    .filter((s) => s.kind === "belt" && s.band_au && (!s.parent || s.parent === star?.address))
    .map((s) => ({ id: s.address, name: s.label, a_in_m: s.band_au![0] * KM_PER_AU * 1000, a_out_m: s.band_au![1] * KM_PER_AU * 1000, shape: s.shape ?? "disc", ...(gm ? { gm } : {}) }));
}

/**
 * The lines that draw a flat band in its frame (display units, centre at the origin): its inner and outer edge in
 * the plane. `dist` maps metres to display units; nothing is drawn past `cap`.
 */
export function bandLines(b: Band3D, dist: (a_m: number) => number, cap: number, seg = 96): [number, number, number][][] {
  if (b.shape !== "disc") return [];
  const circle = (r: number): [number, number, number][] => {
    const out: [number, number, number][] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * 2 * Math.PI;
      out.push([r * Math.cos(a), r * Math.sin(a), 0]);
    }
    return out;
  };
  return [circle(Math.min(cap, dist(b.a_in_m))), circle(Math.min(cap, dist(b.a_out_m)))];
}

/**
 * A shell (the Oort cloud) as a sparse round haze of points (night-sky design section 10): spread evenly over the
 * sphere by the golden angle, at radii from its inner edge outward to `cap`. Deterministic: the same shell always
 * draws the same points.
 */
export function shellDots(b: Band3D, dist: (a_m: number) => number, cap: number, n = 420): [number, number, number][] {
  if (b.shape !== "sphere") return [];
  const r0 = Math.min(cap - 1, dist(b.a_in_m));
  const golden = Math.PI * (3 - Math.sqrt(5));
  const out: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const z = 1 - (2 * (i + 0.5)) / n;
    const ring = Math.sqrt(1 - z * z);
    const t = i * golden;
    // Depth through the shell from a second low-discrepancy sequence, so the haze has thickness without randomness.
    const r = r0 + (cap - r0) * ((i * 0.618033988749895) % 1);
    out.push([r * ring * Math.cos(t), r * ring * Math.sin(t), r * z]);
  }
  return out;
}

export function fromPlayerScene(scene: PlayerScene, field: string, mark?: (s: PlayerSubject) => Mark): Body3D[] {
  const out: Body3D[] = [];
  const kids = new Map<string, number>();
  for (const s of scene.subjects) {
    const parent = s.address === scene.scope ? null : (parentOf(s.address, scene.scope) ?? scene.scope);
    const f = fact(s, field);
    const a = typeof f?.value === "number" ? f.value : f?.band ? (f.band[0] + f.band[1]) / 2 : null;
    const i = parent ? (kids.get(parent) ?? 0) : 0;
    if (parent) kids.set(parent, i + 1);
    // Its size, where the audience has it: a sent camera (PV) is said in metres about the world it stands by.
    const r = fact(s, "body.radius");
    const radius_m = typeof r?.value === "number" ? r.value : r?.band ? (r.band[0] + r.band[1]) / 2 : null;
    out.push({ id: s.address, parent, name: subjectName(s), a_m: a, phase_deg: 25 + i * 67, phase_known: false, mark: mark ? mark(s) : null, ...(radius_m && radius_m > 0 ? { radius_m } : {}) });
  }
  return out;
}

export const AU = KM_PER_AU * 1000;

/** The unit direction a body is drawn in from its parent: round its own orbit's plane, run on to the picture's time. */
export const wayOf = (b: Body3D): [number, number, number] => orbitWay({ ...b, at_s: b.phase_at_s }, b.drawn_at_s);

export interface FrameLayout {
  centre: Body3D;
  placed: Body3D[];
  unplaced: Body3D[];
  nodes: FrameNode[];
  /** Display radius of each placed body's orbit (display units), by id. */
  ring: Map<string, number>;
  /** The orbits drawn as the ellipses they are, in display units round the centre, by id. */
  paths: Map<string, [number, number, number][]>;
  inner_m: number;
  outer_m: number;
  /** Metres from the centre to display units, the scale the rings use. */
  dist: (a_m: number) => number;
}

/**
 * Display units: orbits between 1.5 and 10, log-spaced. `held`: the innermost and outermost orbit the scale is made for,
 * metres, in place of those there now (a look ahead keeps today's, so its orbits are seen to move).
 */
export function layout(bodies: readonly Body3D[], centreId: string, held?: readonly [number, number] | null): FrameLayout | null {
  const centre = bodies.find((b) => b.id === centreId);
  if (!centre) return null;
  const kids = bodies.filter((b) => b.parent === centreId);
  const placed = kids.filter((b) => b.a_m !== null && b.a_m > 0).sort((a, b) => a.a_m! - b.a_m!);
  const unplaced = kids.filter((b) => !placed.includes(b));
  const [near, far] = span(placed);
  const inner = held ? held[0] / 1.6 : placed.length ? near / 1.6 : 1;
  const outer = held ? held[1] * 1.25 : placed.length ? far * 1.25 : 10;
  const r = (a: number) => 1.5 + (8.5 * Math.log(a / inner)) / Math.log(outer / inner);
  return { centre, placed, unplaced, ...lay(centre, placed, r), inner_m: inner, outer_m: outer, dist: r };
}

/** The flat chart as its turned face needs it (CF1): Chart 3D lays the system out by the flat chart's own scale, so that seen
 * from straight above the two are the same picture. Pixels are the page's. */
export interface FlatPlan {
  /** What its middle is, and where on the page that stands. */
  centre: string;
  at: readonly [number, number];
  /** How far from the middle a distance is drawn. */
  px(a_m: number): number;
  /** Its distance rings, the major ones with their words. */
  rings: readonly { a_m: number; major: boolean; text: string | null }[];
  /** Its tinted zones, from and to. */
  zones: readonly (readonly [number, number])[];
  /** Whether each world has a tick a moon. */
  ticks: boolean;
}

/** A frame laid out by the flat chart's scale, `unit` display units to its pixel. */
export function layoutFlat(l: FrameLayout, plan: FlatPlan, unit: number): FrameLayout {
  const dist = (a_m: number) => Math.max(0, plan.px(a_m)) * unit;
  const ring = new Map(l.placed.map((b) => [b.id, dist(b.a_m!)]));
  const nodes = l.nodes.map((n) => {
    const d = ring.get(n.id);
    const b = d === undefined ? undefined : l.placed.find((x) => x.id === n.id);
    const w = b && wayOf(b);
    return w ? { ...n, local: [d! * w[0], d! * w[1], d! * w[2]] as FrameNode["local"] } : n;
  });
  return { ...l, ring, nodes, dist };
}

/**
 * Real scale (Alex, 23 Nov 2026): the same frame with distances in proportion, the outermost orbit at 10 display
 * units, and `dist` linear, so a radius through `dist` is the body's true size on the same scale. `held` as in `layout`.
 */
export function layoutReal(bodies: readonly Body3D[], centreId: string, held?: readonly [number, number] | null): FrameLayout | null {
  const centre = bodies.find((b) => b.id === centreId);
  if (!centre) return null;
  const kids = bodies.filter((b) => b.parent === centreId);
  const placed = kids.filter((b) => b.a_m !== null && b.a_m > 0).sort((a, b) => a.a_m! - b.a_m!);
  const unplaced = kids.filter((b) => !placed.includes(b));
  // A world with no moons is drawn at the size Readable gives every centre (CENTRE_DRAWN): before, its scale was
  // ten display units a metre, so the Moon alone was 17 million units across and the camera (60 units out at most)
  // sat inside it.
  const outer = held ? held[1] : placed.length ? span(placed)[1] : centre.radius_m && centre.radius_m > 0 ? (10 * centre.radius_m) / CENTRE_DRAWN : 1;
  const r = (a: number) => (10 * a) / outer;
  return { centre, placed, unplaced, ...lay(centre, placed, r), inner_m: placed.length ? span(placed)[0] : 0, outer_m: outer, dist: r };
}

/** Readable draws every frame's centre this large (display units, its radius). */
export const CENTRE_DRAWN = 0.55;

/** A body of the rest of the system, as seen from a frame: where it is from the frame's centre and its true radius, display units. */
export interface RestBody {
  b: Body3D;
  local: [number, number, number];
  radius: number;
}

/** Metres to a display unit at the scale that is true round a frame's centre. */
export const metresPerUnit = (lay: FrameLayout, real: boolean): number => (real ? 1 / lay.dist(1) : lay.centre.radius_m && lay.centre.radius_m > 0 ? lay.centre.radius_m / CENTRE_DRAWN : 0);

/** A camera told in display units, put back where it stood in metres once a metre is drawn `k` times as long. */
export function sameMetres<P extends readonly (number | undefined)[]>(c: { dist: number; pan: P; heldEye: V3 | null }, k: number) {
  return { dist: c.dist * k, pan: c.pan.map((x) => (x === undefined ? x : x * k)) as unknown as P, heldEye: c.heldEye && (c.heldEye.map((x) => x * k) as V3) };
}

/**
 * Where a place `m` metres from a body is drawn, from where the body itself is: to scale round the centre and out in the
 * rest of the system; on a log frame, where that frame's own scale puts a place that far from its centre, so a tail
 * is drawn out or squeezed as the orbits round it are.
 */
export function placeNear(b: Body3D, lay: FrameLayout, real: boolean): (m: V3) => V3 {
  const node = lay.nodes.find((n) => n.id === b.id);
  if (real || !node || b.id === lay.centre.id || !b.r_m) {
    const k = 1 / metresPerUnit(lay, real);
    return (m) => [m[0] * k, m[1] * k, m[2] * k];
  }
  const r = b.r_m;
  const at = drawnAt(r, lay.dist);
  return (m) => {
    const p = drawnAt([r[0] + m[0], r[1] + m[1], r[2] + m[2]], lay.dist);
    return [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
  };
}

/**
 * The rest of the system as seen from a frame (Alex, 7 Dec 2026: from the Moon in True "i cant see teh earth"; "all
 * system can be there (low low polys in teh distance)", "just spots of the right colour"). A frame lays out only its
 * centre and what circles it, so from the Moon there was no Earth, from Earth no Sun, and from the star no moons.
 *
 * Every body the frame does not lay out is placed where it truly is from the frame's centre, in the frame's display
 * units at the scale that is true round the centre: Real's own scale, or Readable's (the centre drawn CENTRE_DRAWN
 * across its true radius, so what lies outside the frame is seen as it would be from beside the centre world).
 * Readable leaves out what circles a body the frame has laid out on its log scale (a moon of a planet seen from the
 * star): its true place would sit nowhere near its planet as drawn. Real leaves nothing out.
 *
 * One mechanism for any world: parent, siblings, the star, other planets and their moons. Places are worked out down
 * from the bodies' nearest shared parent, each its distance and the way to it round its own orbit (the layout's own rule, `wayOf`),
 * never as one flattened system-wide position (rendering rule 2). A body whose place is spread for display
 * (`phase_known` false) is left out: a made-up place would tell a lie.
 */
export function restOfSystem(bodies: readonly Body3D[], lay: FrameLayout, real: boolean): RestBody[] {
  const centre = lay.centre;
  const perUnit = metresPerUnit(lay, real);
  if (!(perUnit > 0) || !Number.isFinite(perUnit)) return [];
  const byId = new Map(bodies.map((b) => [b.id, b]));
  const laid = new Set(lay.nodes.map((n) => n.id));
  // Each body's chain up to the top, itself first.
  const chain = (b: Body3D): Body3D[] | null => {
    const out: Body3D[] = [b];
    for (let up = b.parent; up !== null; ) {
      const p = byId.get(up);
      if (!p || out.length > 32) return null;
      out.push(p);
      up = p.parent;
    }
    return out;
  };
  const own = (b: Body3D): [number, number, number] | null => {
    if (b.parent === null) return [0, 0, 0];
    if (b.a_m === null || !(b.a_m > 0) || !b.phase_known) return null;
    if (b.path && b.r_m) return b.r_m;
    const w = wayOf(b);
    return [b.a_m * w[0], b.a_m * w[1], b.a_m * w[2]];
  };
  // A chain's first `stop` steps summed: where its first body is from the chain's body at `stop`.
  const down = (c: Body3D[], stop: number): [number, number, number] | null => {
    const p: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < stop; i++) {
      const o = own(c[i]!);
      if (!o) return null;
      p[0] += o[0];
      p[1] += o[1];
      p[2] += o[2];
    }
    return p;
  };
  const from = chain(centre);
  if (!from) return [];
  const out: RestBody[] = [];
  for (const b of bodies) {
    if (laid.has(b.id)) continue;
    const c = chain(b);
    if (!c) continue;
    // Readable: what circles a body laid out on the log scale (other than the centre) stays with that body's frame.
    if (!real && c.some((x, i) => i > 0 && x.id !== centre.id && laid.has(x.id))) continue;
    // Their nearest shared parent: the first of the body's chain that is also in the centre's.
    const k = c.findIndex((x) => from.includes(x));
    if (k < 0) continue;
    const j = from.indexOf(c[k]!);
    const pb = down(c, k);
    const pc = down(from, j);
    if (!pb || !pc) continue;
    const local: [number, number, number] = [(pb[0] - pc[0]) / perUnit, (pb[1] - pc[1]) / perUnit, (pb[2] - pc[2]) / perUnit];
    out.push({ b, local, radius: (b.radius_m && b.radius_m > 0 ? b.radius_m : 0) / perUnit });
  }
  return out;
}

export const hasChildren = (bodies: readonly Body3D[], id: string) => bodies.some((b) => b.parent === id && b.a_m !== null);

/**
 * Every body where it really is, for shadows in True (renderer eclipse.ts): its parent's place plus its own, the
 * kernel's three-dimensional place by date where the scene has it, else its distance and phase in its parent's plane.
 * A body with no radius, no distance or a phase spread for display (a players' scene) is left out: a shadow drawn from
 * a made-up place would tell a lie. The star sits at the origin.
 */
export function placedBodies(bodies: readonly Body3D[]): Map<string, { id: string; at_m: [number, number, number]; radius_m: number; v_m_s?: [number, number, number] }> {
  const byId = new Map(bodies.map((b) => [b.id, b]));
  type V = [number, number, number];
  const at = new Map<string, { p: V; v: V | null } | null>();
  const place = (b: Body3D, depth = 0): { p: V; v: V | null } | null => {
    if (at.has(b.id)) return at.get(b.id)!;
    let out: { p: V; v: V | null } | null = null;
    if (b.parent === null) out = { p: [0, 0, 0], v: [0, 0, 0] };
    else if (depth < 16 && b.phase_known) {
      const up = byId.get(b.parent);
      const base = up ? place(up, depth + 1) : null;
      const w = wayOf(b);
      const own: V | null = b.r_m ?? (b.a_m !== null ? [b.a_m * w[0], b.a_m * w[1], b.a_m * w[2]] : null);
      // A velocity only where the whole chain up to the star has one (each from the kernel's two times).
      const v: V | null = base?.v && b.v_m_s ? [base.v[0] + b.v_m_s[0], base.v[1] + b.v_m_s[1], base.v[2] + b.v_m_s[2]] : null;
      out = base && own ? { p: [base.p[0] + own[0], base.p[1] + own[1], base.p[2] + own[2]], v } : null;
    }
    at.set(b.id, out);
    return out;
  };
  const res = new Map<string, { id: string; at_m: V; radius_m: number; v_m_s?: V }>();
  for (const b of bodies) {
    const q = place(b);
    if (q && b.radius_m && b.radius_m > 0) res.set(b.id, { id: b.id, at_m: q.p, radius_m: b.radius_m, ...(q.v ? { v_m_s: q.v } : {}) });
  }
  return res;
}

/** A world's own frame is come to, and gone from, as the camera is this far off in it, its display units (fudge UR6-into-a-world). */
export const COME_IN = 20;
export const GO_OUT = 30;

/** The same camera told in a world's own frame (`into`) or in the one round it: `at` is where the world is drawn there and
 * `size` how many of its units that world's own unit is. What is looked at, and how large the world looks, stay as they are. */
export function acrossFrames(cam: { pan: readonly [number, number, number?]; dist: number }, at: readonly [number, number, number], size: number, into: boolean): { pan: [number, number, number]; dist: number } {
  const z = cam.pan[2] ?? 0;
  return into
    ? { pan: [(cam.pan[0] - at[0]) / size, (cam.pan[1] - at[1]) / size, (z - at[2]) / size], dist: cam.dist / size }
    : { pan: [at[0] + cam.pan[0] * size, at[1] + cam.pan[1] * size, at[2] + z * size], dist: cam.dist * size };
}
