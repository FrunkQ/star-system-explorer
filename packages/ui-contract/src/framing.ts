// The framing ladder and the one shot function (free camera design, FC1, sections 4.4 and 5).
//
// One press on an object frames it; each further press steps the ladder: the object with what orbits it, the object
// alone, the object with its parent; the central star leads with its close-up and then the whole system. Steps that do
// not exist are skipped. The pattern is V3's (star-system-generator `viewport/camera.ts` `frameLevelsFrom`, and
// `shotSolver.ts`), written fresh: the geometry here is a pinhole camera fitting a sphere, nothing tuned.
//
// Pure: no renderer, no clock, no state. Distances are in whatever units the caller draws in (a view's display units);
// angles in degrees at the edges, radians inside. Every view and desk asks this one function, so they cannot disagree.

/** A rung of the ladder. */
export type FrameStep = "moons" | "alone" | "parent" | "system";

/** What a subject has, in the caller's units, measured about the subject (or the system's centre for `system`). */
export interface FrameFacts {
  /** The subject's drawn radius (0 for a point, such as a barycentre). */
  radius: number;
  /** Reach to the outer edge of the furthest thing drawn orbiting it (0 or absent: nothing does). */
  satellites?: number;
  /** Reach from the subject to the far edge of its parent (0 or absent: it has none, the central star). */
  parent?: number;
  /** Reach of the whole system about its centre; only the central star's ladder offers it. */
  system?: number;
}

/**
 * Which steps exist, in press order. The first press lands on the object and what orbits it (the view almost always
 * wanted, since it shows what the thing holds), or on the object alone when nothing does; then alone; then with its
 * parent; then round again. The central star (no parent, something orbiting) leads with its close-up and steps out to
 * the whole system, so the first press never shrinks it to a point too small to press again (V3's one exception).
 */
export function frameSteps(f: FrameFacts): FrameStep[] {
  const has = (x?: number) => (x ?? 0) > 0;
  if (!has(f.parent)) {
    const out: FrameStep[] = [];
    if (f.radius > 0) out.push("alone");
    if (has(f.system) || has(f.satellites)) out.push("system");
    return out.length ? out : ["system"];
  }
  const out: FrameStep[] = [];
  if (has(f.satellites)) out.push("moons");
  if (f.radius > 0) out.push("alone");
  out.push("parent");
  return out;
}

/** The step a press goes to: the first for a new subject (`current` null), else the next, wrapping round. */
export function nextFrameStep(steps: readonly FrameStep[], current: FrameStep | null): FrameStep {
  if (!steps.length) return "alone";
  const i = current ? steps.indexOf(current) : -1;
  return steps[(i + 1) % steps.length]!;
}

/** The step's name on the strip; `parentName` names the parent ("With Vault"). */
export function frameStepWords(step: FrameStep, parentName?: string): string {
  if (step === "moons") return "With moons";
  if (step === "alone") return "Alone";
  if (step === "parent") return parentName ? `With ${parentName}` : "With parent";
  return "Whole system";
}

/** The lens the view would use, and the picture's shape (width over height). */
export interface Lens {
  fov_deg: number;
  aspect: number;
}
/** How near and far the view's camera may go, and the lenses it may choose. */
export interface Reach {
  min: number;
  max: number;
  /** Narrowest lens allowed (a long lens), degrees across the picture's height. */
  fov_min_deg: number;
  /** Widest lens allowed, degrees. */
  fov_max_deg: number;
}
/** Where a step puts the camera: how far from what it looks at, and through which lens. */
export interface Shot {
  step: FrameStep;
  /** The sphere fitted, in the caller's units: what must be in view. */
  extent: number;
  /** How much of the picture's shorter half-width the sphere fills. */
  fill: number;
  distance: number;
  fov_deg: number;
}

/**
 * How much of the shorter half of the picture each step fills. A world alone fills six tenths of it (about the True
 * close-up's look before this, 25 Nov); a family, a parent or the whole system nine tenths, a tenth left at the edge,
 * V3's border.
 */
export const FRAME_FILL: Record<FrameStep, number> = { alone: 0.6, moons: 0.9, parent: 0.9, system: 0.9 };

const RAD = Math.PI / 180;

/** Half the field across the picture's shorter side, radians. */
function minorHalf(fov_deg: number, aspect: number): number {
  const halfV = (fov_deg * RAD) / 2;
  return aspect >= 1 ? halfV : Math.atan(Math.tan(halfV) * Math.max(1e-6, aspect));
}
/** The lens (degrees across the height) whose shorter half-field is `half` radians. */
function fovForMinorHalf(half: number, aspect: number): number {
  const halfV = aspect >= 1 ? half : Math.atan(Math.tan(half) / Math.max(1e-6, aspect));
  return (2 * halfV) / RAD;
}

/**
 * The distance at which a sphere of radius `r` fills `fill` of the picture's shorter half-width through a lens of
 * shorter half-field `half`. A sphere seen in perspective shows its limb at angle asin(r/d) from its centre, so
 * d = r / sin(atan(fill * tan(half))). This holds from any direction, so a tilted disc (the orbits round a body) never
 * clips at its near edge, which a flat estimate misses.
 */
export function sphereDistance(r: number, fill: number, half: number): number {
  return r / Math.sin(Math.atan(fill * Math.tan(half)));
}
/** The inverse: the shorter half-field that makes a sphere of radius `r` at `d` fill `fill` of it. */
export function sphereHalfField(r: number, fill: number, d: number): number {
  return Math.atan(Math.tan(Math.asin(Math.min(1, r / d))) / fill);
}

/** The sphere a step must hold, from the facts. */
export function frameExtent(step: FrameStep, f: FrameFacts): number {
  const r = Math.max(0, f.radius);
  if (step === "moons") return Math.max(f.satellites ?? 0, r);
  if (step === "parent") return Math.max(f.parent ?? 0, r);
  if (step === "system") return Math.max(f.system ?? 0, f.satellites ?? 0, r);
  return r;
}

/**
 * THE shot function. The view's own lens first; if that would put the camera nearer than it may come, it stands at the
 * nearest it may and takes a longer lens instead, so the subject still fills the frame without the stretched look of a
 * wide lens up close; if it would have to go further than it may, it stands at the furthest and takes a wider lens.
 * Lenses stay inside the view's range; past that the subject is a little smaller or larger than asked, never moved.
 */
export function shotFor(step: FrameStep, f: FrameFacts, lens: Lens, reach: Reach): Shot {
  const fill = FRAME_FILL[step];
  const extent = frameExtent(step, f) || reach.min * 0.2;
  const want = minorHalf(lens.fov_deg, lens.aspect);
  let distance = sphereDistance(extent, fill, want);
  let fov_deg = lens.fov_deg;
  const near = reach.min * 1.05;
  if (distance < near || distance > reach.max) {
    distance = Math.min(reach.max, Math.max(near, distance));
    const half = sphereHalfField(extent, fill, distance);
    fov_deg = Math.min(reach.fov_max_deg, Math.max(reach.fov_min_deg, fovForMinorHalf(half, lens.aspect)));
  }
  return { step, extent, fill, distance, fov_deg };
}

/** One of a set to hold in view: where it is drawn and its drawn radius, in the caller's units. */
export interface SetMember {
  at: readonly [number, number, number];
  r: number;
}
/**
 * The sphere that holds every member (each a small sphere itself): Ritter's bounding sphere, grown to take in each
 * member in turn. Not always the least, but within a few per cent of it and the same on every device. Null for none.
 */
export function setSphere(ms: readonly SetMember[]): { centre: [number, number, number]; radius: number } | null {
  if (!ms.length) return null;
  const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  const far = (from: readonly number[]) => ms.reduce((best, m) => (dist(from, m.at) + m.r > dist(from, best.at) + best.r ? m : best), ms[0]!);
  const a = far(ms[0]!.at);
  const b = far(a.at);
  const ab = dist(a.at, b.at);
  let radius = (ab + a.r + b.r) / 2;
  // The centre on the line from a to b, `radius` from a's far side.
  const t = ab > 0 ? (radius - a.r) / ab : 0;
  let centre: [number, number, number] = [a.at[0] + (b.at[0] - a.at[0]) * t, a.at[1] + (b.at[1] - a.at[1]) * t, a.at[2] + (b.at[2] - a.at[2]) * t];
  for (const m of ms) {
    const d = dist(centre, m.at);
    if (d + m.r <= radius) continue;
    const grown = (radius + d + m.r) / 2;
    const k = d > 0 ? (grown - radius) / d : 0;
    centre = [centre[0] + (m.at[0] - centre[0]) * k, centre[1] + (m.at[1] - centre[1]) * k, centre[2] + (m.at[2] - centre[2]) * k];
    radius = grown;
  }
  return { centre, radius };
}
/** Frame these (design 4.4): THE shot function given a set: their sphere, held as a family is (nine tenths). */
export function shotForSet(ms: readonly SetMember[], lens: Lens, reach: Reach): (Shot & { centre: [number, number, number] }) | null {
  const s = setSphere(ms);
  if (!s) return null;
  return { ...shotFor("moons", { radius: s.radius, satellites: s.radius }, lens, reach), centre: s.centre };
}

/** Whether a press on an object frames it on this desk: Explore and Play yes; Edit only selects (design question 4b). */
export function pressFrames(desk: string | undefined): boolean {
  return desk !== "build" && desk !== "edit";
}

/** What a view says about framing the selected object: its steps in press order, named, and the one in view (null
 * once the hand has moved the camera, or before any step). Kept on the workspace for the strip on the place line. */
export interface Framing {
  subject: string;
  steps: { step: FrameStep; label: string }[];
  step: FrameStep | null;
}
/** An ask to frame an object, from outside its view (the strip, the picker): at this step, or as a press would. `n`
 * is new for each ask, so the same ask twice is two presses. "@system" is the whole system. */
export interface FrameAsk {
  id: string;
  step?: FrameStep;
  n: number;
  /** FC4: a camera move on it in place of framing: Orbit it, Look at it from here, Look from it. */
  move?: "orbit" | "look-at" | "look-from";
}
