// Orbits by date (U11 part 2): where each body is at the time being viewed,
// from the kernel's `orbits_at` (two-body Kepler, local to each host). The
// views draw from the scene, so the shell lays the phases onto the scene and
// every view (chart, 3D, sound, players' data) moves together. Positions are
// the kernel's (rendering rule 5); this file only builds the request and reads
// the reply.
import type { SceneSubject, SystemScene } from "./scene.ts";
import { constant } from "./sheet.ts";
import { notKept } from "./small-bodies.ts";

export const M_SUN = constant("M_sun");
export const M_EARTH = constant("M_earth");
export const AU_M = constant("au");

export interface OrbitPlaced {
  address: string;
  placed: boolean;
  parent?: string;
  period_s?: number;
  /** "measured" when it follows a motion model (RW17: a published series, inside its span). */
  phase_source?: "derived" | "resolved" | "measured";
  missing?: string[];
  /** The motion model it follows and its span (universe seconds), or why the one it names is not used. */
  motion?: { model: string; from_s?: number; to_s?: number; unused?: string };
  /**
   * `motion`: "measured" inside the model's span, "plausible" outside it (a plain orbit fitted at its edge), absent once
   * an orbit set by hand has taken over. `past_closest_rad`: how far past its closest point a body with a model is, as
   * its facts do not hold its orbit's angles. `r_m` is from its host, `sys_m` from the whole system's barycentre.
   */
  at?: { at_s: number; r_m: [number, number, number]; sys_m?: [number, number, number]; phase_deg: number; motion?: "measured" | "plausible"; past_closest_rad?: number; axes?: [[number, number, number], [number, number, number]] }[];
}

export const factValue = (s: Pick<SceneSubject, "facts">, field: string): number | undefined => {
  const v = s.facts.find((f) => f.field === field)?.value;
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
};

/** A body's mass in kilograms from the scene's facts (solar or Earth masses), if it has one. */
export function massKg(s: SceneSubject): number | undefined {
  const sun = factValue(s, "mass_sun");
  if (sun !== undefined) return sun * M_SUN;
  const earth = factValue(s, "mass_earth");
  if (earth !== undefined) return earth * M_EARTH;
  return undefined;
}

/**
 * From how stretched an orbit is drawn as it is, its eccentricity. The frames lay orbits out as circles, flat, one
 * ring to each distance, which every planet's nearly is; a comet on such a circle would stand seventeen times the
 * Earth's distance from the Sun on the day it is inside Venus's. A drawing's choice (fudge register, ORBIT-stretched).
 */
export const STRETCHED_E = 0.25;

/** Mean anomaly (radians) for a true anomaly (degrees) on an orbit of eccentricity e. */
export function meanFromTrue(true_deg: number, e: number): number {
  const nu = (true_deg * Math.PI) / 180;
  const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
  const M = E - e * Math.sin(E);
  return ((M % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
}

/**
 * The `bodies` to send for a scene the kernel does not hold (a fixture): each
 * orbiting body's elements, with its drawn phase as its place at `epoch_s`
 * (periapsis along the reference direction, so the phase is the true
 * anomaly), and each host's mass. A system the kernel holds sends no bodies:
 * the kernel reads its own facts and resolves any missing phase itself.
 */
export function orbitBodies(scene: SystemScene, epoch_s: bigint): { address: string; facts: Record<string, number | string | bigint> }[] | undefined {
  if (!scene.fixture) return undefined;
  const primary = scene.subjects.find((s) => !s.orbit && (s.kind === "star" || !s.parent))?.address;
  const out: { address: string; facts: Record<string, number | string | bigint> }[] = [];
  for (const s of scene.subjects) {
    const facts: Record<string, number | string | bigint> = {};
    const m = massKg(s);
    if (m !== undefined) facts["body.mass"] = m;
    if (s.orbit) {
      const e = Math.min(0.99, Math.max(0, factValue(s, "eccentricity") ?? 0));
      const host = s.parent ?? primary;
      if (host) facts["orbit.host"] = host;
      facts["orbit.semi_major_axis"] = s.orbit.a_au * AU_M;
      facts["orbit.eccentricity"] = e;
      facts["orbit.mean_anomaly_at_epoch"] = meanFromTrue(s.orbit.phase_deg, e);
      facts["orbit.epoch"] = epoch_s;
    }
    if (Object.keys(facts).length) out.push({ address: s.address, facts });
  }
  return out;
}

/** Each placed body's phase at the reply's first time. */
export function phasesFrom(bodies: readonly OrbitPlaced[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const b of bodies) {
    const p = b.placed ? b.at?.[0]?.phase_deg : undefined;
    if (typeof p === "number" && Number.isFinite(p)) out.set(b.address, p);
  }
  return out;
}

/** Each placed body's period from the kernel's reply (seconds), for running it on between answers (CLK1). */
export function periodsFrom(bodies: readonly OrbitPlaced[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const b of bodies) if (b.placed && typeof b.period_s === "number" && Number.isFinite(b.period_s) && b.period_s > 0) out.set(b.address, b.period_s);
  return out;
}

/** Each placed body's place from its host's centre at the reply's first time (metres): eclipses need the third axis. */
export function placesFrom(bodies: readonly OrbitPlaced[]): Map<string, [number, number, number]> {
  const out = new Map<string, [number, number, number]>();
  for (const b of bodies) {
    const r = b.placed ? b.at?.[0]?.r_m : undefined;
    if (r && r.length === 3 && r.every((x) => Number.isFinite(x))) out.set(b.address, [r[0], r[1], r[2]]);
  }
  return out;
}

/**
 * Each body's own axes at the reply's first time, where it has a spin model (RW17 part 3): x toward longitude 0 on its
 * equator and z its north pole, in the frame of `r_m`. The drawing turns the world by them.
 */
export function axesFrom(bodies: readonly OrbitPlaced[]): Map<string, [[number, number, number], [number, number, number]]> {
  const out = new Map<string, [[number, number, number], [number, number, number]]>();
  for (const b of bodies) {
    const a = b.placed ? b.at?.[0]?.axes : undefined;
    if (a && a.length === 2 && a.every((v) => v.length === 3 && v.every((x) => Number.isFinite(x)))) out.set(b.address, [a[0], a[1]]);
  }
  return out;
}

/**
 * The scene with every body where it is at universe second `at` (`orbits_at`), for a picture of a date that is not the
 * one in view: a postcard's own. `epoch` is the campaign's calendar start, which the picture's clock counts from. A
 * kernel that cannot say leaves the scene as it is.
 */
export async function placedAt(session: Pick<import("./session.ts").ViewSession, "orbitsAt">, scene: SystemScene, at: bigint, epoch: bigint): Promise<SystemScene> {
  const r = await session.orbitsAt(scene.system, [at, at - BigInt(MOTION_STEP_S)], orbitBodies(scene, epoch), notKept(scene));
  if (!r.ok) return scene;
  const b = r.bodies;
  return withPhases(scene, phasesFrom(b), placesFrom(b), motionsFrom(b), { at_s: Number(at - epoch), periods: periodsFrom(b) }, axesFrom(b));
}

/** Seconds between the two times the shell asks for, so each body's velocity is its move between them. */
export const MOTION_STEP_S = 60;

/**
 * Each placed body's velocity from its host (m/s): its move from the reply's second time to its first, over the time
 * between: MOTION_STEP_S, as every asker asks (the reply's own clock times are past what a number holds to the second, so
 * their difference came out as 64). Shadows read a caster where it was when the light went by.
 */
export function motionsFrom(bodies: readonly OrbitPlaced[]): Map<string, [number, number, number]> {
  const out = new Map<string, [number, number, number]>();
  for (const b of bodies) {
    const [a, z] = [b.placed ? b.at?.[0] : undefined, b.placed ? b.at?.[1] : undefined];
    const dt = MOTION_STEP_S;
    if (!a || !z || a.r_m.length !== 3 || z.r_m.length !== 3) continue;
    const v: [number, number, number] = [(a.r_m[0] - z.r_m[0]) / dt, (a.r_m[1] - z.r_m[1]) / dt, (a.r_m[2] - z.r_m[2]) / dt];
    if (v.every((x) => Number.isFinite(x))) out.set(b.address, v);
  }
  return out;
}

/**
 * The scene with each body moved to its phase (and its place and velocity, when given); bodies the kernel could not
 * place keep theirs. Given `clock` (the clock time the phases are for, seconds since the campaign's epoch, and each
 * body's period), each orbit carries them, so a view can run the body on smoothly between answers (picture-clock.ts
 * `phaseAt`, CLK1). Given `axes`, a world with a spin model carries its own axes at that time (RW17 part 3).
 */
export function withPhases(scene: SystemScene, phases: ReadonlyMap<string, number> | null, places?: ReadonlyMap<string, [number, number, number]> | null, motions?: ReadonlyMap<string, [number, number, number]> | null, clock?: { at_s: number; periods: ReadonlyMap<string, number> } | null, axes?: ReadonlyMap<string, [[number, number, number], [number, number, number]]> | null): SystemScene {
  if (!phases || !phases.size) return scene;
  let moved = false;
  const subjects = scene.subjects.map((s) => {
    const p = s.orbit ? phases.get(s.address) : undefined;
    const r = s.orbit ? places?.get(s.address) : undefined;
    const v = s.orbit ? motions?.get(s.address) : undefined;
    const period_s = clock?.periods.get(s.address);
    const ax = s.orbit ? axes?.get(s.address) : undefined;
    if (p === undefined || !s.orbit || (p === s.orbit.phase_deg && !s.orbit.spread && !r && period_s === undefined && !ax)) return s;
    moved = true;
    const { spread: _spread, ...orbit } = s.orbit;
    return { ...s, orbit: { ...orbit, phase_deg: p, ...(r ? { r_m: r } : {}), ...(v ? { v_m_s: v } : {}), ...(period_s !== undefined && clock ? { period_s, at_s: clock.at_s } : {}), ...(ax ? { axes: ax } : {}) } };
  });
  return moved ? { ...scene, subjects } : scene;
}
