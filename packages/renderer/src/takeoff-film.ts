// The film of a takeoff (LP3; Alex 27 Dec 2026: "so we can see a takeoff vodeo"): a flown climb cut into shots, as
// landing-film.ts cuts a landing. A shot is data: a camera, the mark in the climb that ends it, and how fast it plays. The
// marks are the climb's own events (its engines lighting, its letting go, clear of the tower, its hardest push, a stage
// falling away), read from the kernel's plan, so the same list cuts any rocket on any world: a shot whose mark never comes
// is not in that film. Near the pad it plays at life's own speed, because a rocket that heavy is slow and that is the
// picture. Pure: positions in the site's frame in metres (east, north, up), seconds from the letting go; nothing here draws.
import { constant, stayed, type AscentPlan, type AscentSample, type StageHome } from "../../ui-contract/src/index.ts";
import type { FilmClock, FilmView } from "./landing-film.ts";
import type { StagedRocket } from "./rocket-stages.ts";
import { clearedTo } from "./ground-built.ts";

type V3 = [number, number, number];

/**
 * Where a shot is seen from. `pad`: standing back from the pad, the whole of it in frame. `mount`: low beside the mount,
 * at the engines. `tower`: from the tower's top, down the rocket's side. `track`: from the ground, a long lens following it
 * up. `beside`: flying with it. `aboard`: on its hull, looking back at the ground. `behind`: below and astern, looking up
 * past it at the dark. `parting`: on the hull of the stage above, looking back at the one that falls away. `home`: flying with a stage that goes back to the pad (home-film.ts), where one does.
 */
export const TAKEOFF_CAMERAS = ["pad", "mount", "tower", "track", "beside", "aboard", "behind", "parting", "home"] as const;
export type TakeoffCamera = (typeof TAKEOFF_CAMERAS)[number];
export const TAKEOFF_CAMERA_WORDS: Record<TakeoffCamera, { label: string; says: string }> = {
  pad: { label: "Pad", says: "From across the pad, the rocket and its tower in the picture" },
  mount: { label: "Engines", says: "Low beside the mount, as the engines light" },
  tower: { label: "Tower", says: "From the top of the tower, looking down the rocket's side" },
  track: { label: "Ground", says: "From the ground, a long lens following it up" },
  beside: { label: "Beside", says: "Flying with it, to one side" },
  aboard: { label: "Aboard", says: "From its own hull, looking back down at the ground" },
  behind: { label: "Behind", says: "Below and behind it, looking up past it" },
  parting: { label: "Next stage", says: "On the stage above, looking back as the one below falls away" },
  home: { label: "Flying home", says: "Flying with the stage that goes back to the pad" },
};

/** What ends a shot: one of the climb's own events, so many seconds after it (before it when negative), or a height. */
export type TakeoffMark = { on: string; plus_s?: number; /** Which of them, where there are several: 0, or missing, is the first. */ nth?: number } | { height_m: number } | { on: "end" };
export interface TakeoffShot {
  id: string;
  camera: TakeoffCamera;
  until: TakeoffMark;
  /** How long it holds the screen, seconds; missing: as long as it takes in life. */
  seconds?: number;
  /** It watches the stage that flies home, not the rocket. */
  home?: true;
}

/** The film a takeoff opens with. */
export const TAKEOFF_FILM: readonly TakeoffShot[] = [
  { id: "waiting", camera: "pad", until: { on: "ignition", plus_s: 0.6 } },
  { id: "ignition", camera: "mount", until: { on: "release", plus_s: 1.2 } },
  { id: "release", camera: "tower", until: { on: "release", plus_s: 6.5 } },
  { id: "clear", camera: "pad", until: { on: "clear", plus_s: 5 } },
  { id: "climb", camera: "track", until: { on: "mach-1" }, seconds: 10 },
  { id: "push", camera: "beside", until: { on: "max-q", plus_s: 22 }, seconds: 8 },
  { id: "aboard", camera: "aboard", until: { on: "staging", plus_s: -4 }, seconds: 9 },
  { id: "parting", camera: "parting", until: { on: "staging", plus_s: 3 } },
  { id: "staging", camera: "beside", until: { on: "staging", plus_s: 11 } },
  { id: "dark", camera: "behind", until: { on: "staging", plus_s: 45 }, seconds: 9 },
  { id: "away", camera: "aboard", until: { on: "staging", nth: 1, plus_s: -45 }, seconds: 7 },
  { id: "thin", camera: "beside", until: { on: "staging", nth: 1, plus_s: -5 }, seconds: 5 },
  { id: "parting-2", camera: "parting", until: { on: "staging", nth: 1, plus_s: 7 } },
  { id: "staging-2", camera: "beside", until: { on: "staging", nth: 1, plus_s: 15 } },
  { id: "last-burn", camera: "behind", until: { on: "orbit", plus_s: -5 }, seconds: 8 },
  { id: "orbit", camera: "beside", until: { on: "end" }, seconds: 12 },
];
/** From a liquid it goes as its engines light: low beside the hull until they are out, with no tower to look from. */
export const AFLOAT_FILM: readonly TakeoffShot[] = [
  { id: "waiting", camera: "pad", until: { on: "ignition", plus_s: 0.6 } },
  { id: "leaves", camera: "mount", until: { on: "clear-of-liquid", plus_s: 1 } },
  ...TAKEOFF_FILM.slice(TAKEOFF_FILM.findIndex((s) => s.id === "clear")),
];
/** After the parting, where a stage of it flies home to be caught: the rocket goes its way in one shot between. */
export const HOME_FILM: readonly TakeoffShot[] = [
  ...TAKEOFF_FILM.slice(0, TAKEOFF_FILM.findIndex((s) => s.id === "staging") + 1),
  { id: "burns-back", camera: "home", until: { on: "home-cutoff", plus_s: 5 }, seconds: 10, home: true },
  { id: "away", camera: "beside", until: { on: "home-cutoff", plus_s: 40 }, seconds: 5 },
  { id: "falls", camera: "home", until: { on: "home-brake", plus_s: -14 }, seconds: 12, home: true },
  { id: "comes", camera: "track", until: { on: "home-brake", plus_s: 3 }, seconds: 8, home: true },
  { id: "arms", camera: "pad", until: { on: "home-caught", plus_s: -3.5 }, home: true },
  { id: "caught", camera: "tower", until: { on: "home-caught", plus_s: 4 }, home: true },
  { id: "held", camera: "pad", until: { on: "end" }, seconds: 7, home: true },
];
/** The film opens this long before the engines light, and runs on this long once in orbit; one that never gets there is left
 * so long after its first stage falls. */
const OPENS_S = 3.5;
const GLIDES_S = 7;
const RUNS_ON_S = 75;
/** With a stage coming home it runs on this long after that is held. */
const HELD_S = 11;
/** A shot with less of the climb than this is dropped: it would be a flash. */
const SHORTEST_S = 1;

export interface TakeoffCut {
  shot: TakeoffShot;
  from_s: number;
  to_s: number;
}

const eventAt = (p: AscentPlan, kind: string, home: StageHome | null = null, nth = 0): number | null => [...p.ascent.events, ...(home?.events ?? [])].filter((e) => e.kind === kind)[nth]?.t_s ?? null;
/** Seconds of the climb the film covers. */
export function takeoffSpan(p: AscentPlan, home: StageHome | null = null): [number, number] {
  const tel = p.ascent.telemetry;
  const last = tel[tel.length - 1]?.t_s ?? 0;
  const lit = eventAt(p, "ignition") ?? tel[0]?.t_s ?? 0;
  const staged = eventAt(p, "staging");
  if (home) return [lit - OPENS_S, home.from_s + (home.path.at(-1)?.[0] ?? 0) + HELD_S];
  const orbit = eventAt(p, "orbit");
  if (orbit !== null) return [lit - OPENS_S, orbit + GLIDES_S];
  // One that cannot lift holds, shuts down and stands there.
  return [lit - OPENS_S, stayed(p) ? last + 5 : Math.min(last, staged === null ? Math.max(200, 0.4 * last) : staged + RUNS_ON_S)];
}
export function takeoffMarkAt(m: TakeoffMark, p: AscentPlan, home: StageHome | null = null): number | null {
  if ("height_m" in m) {
    const tel = p.ascent.telemetry;
    const i = tel.findIndex((s) => s.altitude_m >= m.height_m);
    return i < 0 ? null : tel[i]!.t_s;
  }
  if (m.on === "end") return takeoffSpan(p, home)[1];
  const t = eventAt(p, m.on, home, "nth" in m ? m.nth : 0);
  return t === null ? null : t + ("plus_s" in m ? (m.plus_s ?? 0) : 0);
}

/** The shots as they fall in this climb, end to end. */
export function cutTakeoff(shots: readonly TakeoffShot[], p: AscentPlan, home: StageHome | null = null): TakeoffCut[] {
  const [from, end] = takeoffSpan(p, home);
  const out: TakeoffCut[] = [];
  let at = from;
  for (const shot of shots) {
    const t = takeoffMarkAt(shot.until, p, home);
    if (t === null || Math.min(t, end) - at < SHORTEST_S) continue;
    out.push({ shot, from_s: at, to_s: Math.min(t, end) });
    at = Math.min(t, end);
  }
  if (!out.length) return [{ shot: shots[0] ?? TAKEOFF_FILM[0]!, from_s: from, to_s: end }];
  out[out.length - 1]!.to_s = end;
  return out;
}

/** The film's clock (played by landing-film.ts `playOn`): each shot at its own steady rate, never slower than life. */
export function takeoffClock(cuts: readonly TakeoffCut[]): FilmClock & { length_s: number } {
  const long = cuts.map((c) => Math.min(c.to_s - c.from_s, c.shot.seconds ?? Infinity));
  const length_s = long.reduce((a, b) => a + b, 0) || 1;
  const clock = { t_s: [cuts[0]?.from_s ?? 0], u: [0], length_s };
  let done = 0;
  cuts.forEach((c, i) => {
    done += long[i]!;
    clock.t_s.push(c.to_s);
    clock.u.push(done / length_s);
  });
  clock.u[clock.u.length - 1] = 1;
  return clock;
}

/** The climb's figures at a second of it. */
export function ascentAt(tel: readonly AscentSample[], t_s: number): AscentSample {
  let [lo, hi] = [0, tel.length - 1];
  if (!(t_s > tel[0]!.t_s)) return { ...tel[0]!, engines: 0, thrust: 0, t_s };
  if (t_s >= tel[hi]!.t_s) {
    // Its engines out, it goes on as it went.
    const z = tel[hi]!;
    return { ...z, t_s, engines: 0, thrust: 0, jet_m: 0, downrange_km: z.downrange_km + (Math.sqrt(Math.max(0, z.speed_m_s ** 2 - z.vertical_m_s ** 2)) / 1000) * (t_s - z.t_s) };
  }
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (tel[m]!.t_s <= t_s) lo = m;
    else hi = m;
  }
  const [a, b] = [tel[lo]!, tel[hi]!];
  const dt = b.t_s - a.t_s;
  const f = dt > 0 ? (t_s - a.t_s) / dt : 1;
  const out = { ...a, t_s };
  for (const k of ["speed_m_s", "vertical_m_s", "orbit_speed_m_s", "accel_g", "pitch_deg", "mass_kg", "q_pa", "mach", "air_pa", "thrust"] as const) out[k] = a[k] + (b[k] - a[k]) * f;
  // Jets open by orders as the air goes: by equal ratios. One lighting or going out is as wide as it burns, and only its
  // push comes or goes.
  for (const k of ["jet_m", "jet_deg"] as const) out[k] = a[k] > 0 && b[k] > 0 ? a[k] * Math.pow(b[k] / a[k], f) : a[k] || b[k];
  // Between two samples it goes by its speed at each, or it would start off with a jerk.
  const curve = (p: number, q: number, u: number, v: number) => {
    const [f2, f3] = [f * f, f * f * f];
    return (2 * f3 - 3 * f2 + 1) * p + (f3 - 2 * f2 + f) * dt * u + (3 * f2 - 2 * f3) * q + (f3 - f2) * dt * v;
  };
  const level = (s: AscentSample) => Math.sqrt(Math.max(0, s.speed_m_s ** 2 - s.vertical_m_s ** 2)) / 1000;
  // Never under where it stood to leave: the pad, or as deep as it floats.
  const stood = tel[0]!.altitude_m;
  out.altitude_m = t_s <= 0 ? stood : Math.max(stood, curve(a.altitude_m, b.altitude_m, a.vertical_m_s, b.vertical_m_s));
  out.downrange_km = curve(a.downrange_km, b.downrange_km, level(a), level(b));
  return out;
}

/** Where a thing `altitude_m` over the pad's foot and so far downrange is, and which way up and on are there. */
export function placeOver(altitude_m: number, downrange_km: number, heading_deg: number, foot_z: number, radius_m: number): { at: V3; up: V3; on: V3 } {
  const h = (heading_deg * Math.PI) / 180;
  const th = (downrange_km * 1000) / radius_m;
  const r = radius_m + foot_z + altitude_m;
  const [e, n] = [Math.sin(h), Math.cos(h)];
  const [s, c] = [Math.sin(th), Math.cos(th)];
  // By the versed sine, so that metres survive beside a world's radius.
  return { at: [e * r * s, n * r * s, foot_z + altitude_m - r * 2 * Math.sin(th / 2) ** 2], up: [e * s, n * s, c], on: [e * c, n * c, -s] };
}

/** How one thing moves: its foot's place and which way its nose points, the way it rolls held to the pad's own north. */
export interface BodyPose {
  key: string;
  at: V3;
  nose: V3;
  /** Its engines burn. */
  lit: boolean;
  /** A stage that has fallen away, a thing let go. */
  loose: boolean;
}

const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const add = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** The rocket whole: its foot and nose at a second. `foot_z`: its nozzles' height on the pad, site frame. */
export function rocketAt(p: AscentPlan, foot_z: number, t_s: number): { at: V3; nose: V3; up: V3; on: V3; s: AscentSample } {
  const s = ascentAt(p.ascent.telemetry, t_s);
  const w = placeOver(s.altitude_m, s.downrange_km, p.heading_deg, foot_z, p.radius_m);
  const a = (s.pitch_deg * Math.PI) / 180;
  // Straight up on the pad and until it has begun to tip.
  const nose = t_s <= 0 ? w.up : norm(add([w.up[0] * Math.sin(a), w.up[1] * Math.sin(a), w.up[2] * Math.sin(a)], w.on, Math.cos(a)));
  return { at: w.at, nose, up: w.up, on: w.on, s };
}

/** How fast a dropped stage draws back from the one above it as its small rockets push it off, m/s². A picture value
 * where the stages part (fudge register, LP3-film); after that each goes its own way as the kernel flew it. */
const PUSHED_OFF_M_S2 = 1.6;
/** What is shed off the front (an escape tower) has a motor of its own: how fast it goes off ahead and to one side of the
 * rocket, m/s, once that has burnt, and for how many seconds it burns. Picture values (fudge register, LP3-film); then
 * it coasts, and the rocket, still burning, goes past it. */
const PULLED_OFF = { ahead_m_s: 30, aside_m_s: 7, burns_s: 1 } as const;
/** How a dropped thing turns over: degrees a second, growing as it leaves. */
const TURNS_DEG_S = 1.6;

/** Every body of the rocket at a second of the climb: together until each falls away. */
export function bodiesAt(p: AscentPlan, r: StagedRocket, foot_z: number, t_s: number): BodyPose[] {
  const whole = rocketAt(p, foot_z, t_s);
  const gone = new Map(p.ascent.dropped.map((d) => [d.stage, d]));
  const shedAt = (name: string) => p.ascent.events.find((e) => e.kind === "shed" && e.text.startsWith(name))?.t_s ?? null;
  const lit = whole.s.engines > 0 && whole.s.thrust > 0;
  const tip = Math.max(...r.bodies.map((b) => b.to_m));
  return r.bodies.map((b): BodyPose => {
    const d = b.kind === "stage" ? gone.get(b.stage) : undefined;
    const t0 = d?.t_s ?? (b.kind === "shed" ? shedAt(b.name) : null);
    if (t0 === null || t_s < t0) return { key: b.key, at: whole.at, nose: whole.nose, lit: b.kind === "stage" && b.stage === whole.s.stage && lit, loose: false };
    const then = rocketAt(p, foot_z, t0);
    const dt = t_s - t0;
    // Where it would be, coasting as it was let go; its own track once that has been flown a while.
    const back = 0.5 * PUSHED_OFF_M_S2 * Math.min(dt, 6) ** 2 + PUSHED_OFF_M_S2 * 6 * Math.max(0, dt - 6);
    const speed = whole.s.speed_m_s;
    const w = d ? placeOver(...coasted(d.track, t_s), p.heading_deg, foot_z, p.radius_m) : null;
    const drift = w ? w.at : add(whole.at, whole.nose, -0.25 * Math.min(speed, 40) * dt * dt);
    const mid = (b.from_m + b.to_m) / 2;
    const turn = (TURNS_DEG_S * Math.PI * dt * smooth(1, 14, dt)) / 180;
    if (!d && b.to_m > tip - 0.01) {
      const went = dt < PULLED_OFF.burns_s ? (0.5 * dt * dt) / PULLED_OFF.burns_s : dt - PULLED_OFF.burns_s / 2;
      const ahead = PULLED_OFF.ahead_m_s * went - 0.5 * then.s.accel_g * constant("g0") * dt * dt;
      // To the side of its way, or the pad's east where it points straight up.
      const aside = Math.hypot(...cross(then.nose, then.up)) > 0.02 ? norm(cross(then.up, then.nose)) : ([1, 0, 0] as V3);
      const nose = norm(add([then.nose[0] * Math.cos(turn), then.nose[1] * Math.cos(turn), then.nose[2] * Math.cos(turn)], aside, Math.sin(turn)));
      return { key: b.key, at: add(add(add(whole.at, whole.nose, mid + ahead), aside, PULLED_OFF.aside_m_s * went), nose, -mid), nose, lit: false, loose: true };
    }
    const nose = norm(add([then.nose[0] * Math.cos(turn), then.nose[1] * Math.cos(turn), then.nose[2] * Math.cos(turn)], then.up, -Math.sin(turn)));
    // It turns about its own middle, not the rocket's foot.
    const held = add(add(drift, then.nose, mid - back), nose, -mid);
    return { key: b.key, at: held, nose, lit: false, loose: true };
  });
}
/** Height and range along a fall kept every few seconds, on a curve through its neighbours. */
function coasted(track: readonly (readonly [number, number, number])[], t: number): [number, number] {
  let i = track.findIndex((q) => q[0] >= t);
  if (i < 0) i = track.length - 1;
  i = Math.min(track.length - 2, Math.max(1, i));
  if (track.length < 3) return [track[0]![1], track[0]![2]];
  const [a, b, c] = [track[i - 1]!, track[i]!, track[i + 1]!];
  const w = (x: number, y: number, z: number) => ((t - y) * (t - z)) / ((x - y) * (x - z));
  const [wa, wb, wc] = [w(a[0], b[0], c[0]), w(b[0], a[0], c[0]), w(c[0], a[0], b[0])];
  return [wa * a[1] + wb * b[1] + wc * c[1], wa * a[2] + wb * b[2] + wc * c[2]];
}

/** How far round a rocket's pad no tree is let stand: the rule for everything built (`clearedTo`), for a pad 1.1 lengths of
 * its rocket out and the rocket on it. A Saturn V's is 450 m, about Launch Complex 39A's own quarter of a square mile. */
export const padCleared = (length_m: number): number => clearedTo(1.1 * length_m, length_m);

export interface TakeoffPlace {
  plan: AscentPlan;
  rocket: StagedRocket;
  /** The nozzles' height on the pad, and the ground's under it, site frame. */
  foot_z: number;
  ground_z: number;
  /** The tower's top over the nozzles, metres, and how far from the middle the pad reaches. */
  clear_m: number;
  pad_m: number;
  /** Which ways the flame leaves the pad (launch-pad.ts); missing: north and south. */
  ways?: readonly (readonly [number, number])[];
  /** How tall what grows here stands, metres (0 or left out: nothing does). */
  tops_m?: number;
  /** The drawn ground's height at a point (NaN where none is drawn). */
  ground: (x: number, y: number) => number;
}

/** Where the pad is watched from: south-west of it, and out of the way its cloud is led, which hides all in it. */
export const padWatch = (ways?: TakeoffPlace["ways"]): [number, number] => (ways?.some(([e]) => Math.abs(e) > 0.7) ? [-0.42, -0.91] : [-0.8, -0.6]);

/** How long the camera takes to go over from the whole rocket to what is left of it, seconds. */
const GOES_OVER_S = 6;

/** How long after a parting the camera on the stage above still looks back at it, seconds. */
const WATCHES_S = 30;

/** A shot's camera at a second of the climb; `share` is how far through the shot. */
export function takeoffView(camera: TakeoffCamera, p: TakeoffPlace, t_s: number, share: number): FilmView {
  const r = rocketAt(p.plan, p.foot_z, t_s);
  // What is left of it: its foot moves up as stages go.
  const live = p.rocket.bodies.filter((b) => b.kind !== "stage" || !p.plan.ascent.dropped.some((d) => d.stage === b.stage && d.t_s <= t_s));
  const [foot, hi] = [Math.min(...live.map((b) => b.from_m)), Math.max(...live.map((b) => b.to_m))];
  // A camera that flies with it goes over to what is left as the two draw apart, not in one picture. One on the hull has
  // to be on what is left.
  const last = p.plan.ascent.dropped.filter((d) => d.t_s <= t_s).reduce<number | null>((a, d) => Math.max(a ?? d.t_s, d.t_s), null);
  const before = last === null ? foot : Math.min(...p.rocket.bodies.filter((b) => b.kind !== "stage" || !p.plan.ascent.dropped.some((d) => d.stage === b.stage && d.t_s < last)).map((b) => b.from_m));
  const lo = last === null || camera === "aboard" ? foot : before + (foot - before) * smooth(0, GOES_OVER_S, t_s - last);
  const L = p.rocket.flown.length_m;
  const D = p.rocket.foot_m;
  const mid = add(r.at, r.nose, (lo + hi) / 2);
  const h = (p.plan.heading_deg * Math.PI) / 180;
  const onto = (from: V3, to: V3): V3 => norm([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
  const stand = (x: number, y: number, up: number): V3 => {
    const g = p.ground(x, y);
    return [x, y, (Number.isFinite(g) ? g : p.ground_z) + up];
  };
  const upright = (f: V3): V3 => (Math.abs(f[2]) > 0.985 ? [Math.sin(h), Math.cos(h), 0] : [0, 0, 1]);

  if (camera === "pad") {
    // South-west of it, clear of the flame, low: the mount, the tower north of it and the sky it goes to.
    const far = Math.max(2.1 * L, 1.7 * p.pad_m);
    const [x, y] = padWatch(p.ways);
    const eye = stand(x * far, y * far, 2.2);
    const base = p.foot_z - eye[2];
    const tall = p.foot_z + p.clear_m;
    // Framed on the pad until the rocket nears the top of the picture, and then on the rocket.
    const nose = r.at[2] + L * r.nose[2];
    const aim: V3 = [0.5 * r.at[0], 0.5 * r.at[1], Math.max(eye[2] + 0.44 * (tall - eye[2]), nose - 0.60 * L)];
    const forward = onto(eye, aim);
    return { eye, forward, up: upright(forward), fov_deg: ((2 * Math.atan((0.72 * (p.clear_m + base)) / far) * 180) / Math.PI) * (1 - 0.06 * share) };
  }
  if (camera === "mount" && p.plan.afloat) {
    // On the liquid beside it, far enough off to see it come up out of there, and looking up after it as it goes.
    const eye: V3 = [-2.9 * D, -1.4 * D, p.ground_z + 0.2 * D];
    const out = Math.max(p.ground_z, r.at[2]);
    const forward = onto(eye, [0.5 * r.at[0], 0.5 * r.at[1], 0.45 * out + 0.55 * (r.at[2] + L)]);
    return { eye, forward, up: upright(forward), fov_deg: 66 };
  }
  if (camera === "mount") {
    // Beside the mount, across the way the flame goes, looking a little up at the engines.
    const out = 1.75 * D + 1;
    const eye: V3 = [-0.9 * out, -0.44 * out, p.foot_z + 0.24 * D];
    const aim: V3 = [0, 0, p.foot_z + (0.22 + 0.16 * share) * D];
    const forward = onto(eye, aim);
    return { eye, forward, up: [0, 0, 1], fov_deg: 58 };
  }
  if (camera === "tower") {
    // Off the tower's south-west corner near its top, down the rocket's side to the mount.
    const eye: V3 = [-1.05 * D - 2, 1.15 * D + 3, p.foot_z + 0.86 * Math.min(p.clear_m, L)];
    const aim: V3 = [-0.12 * D, 0, p.foot_z + 0.08 * L + 0.55 * (r.at[2] - p.foot_z)];
    const forward = onto(eye, aim);
    return { eye, forward, up: upright(forward), fov_deg: 62 };
  }
  if (camera === "track") {
    // From a few kilometres off, south of its way, a lens that keeps it the same size until no lens could. In a wood it
    // stands on a mast over the tops: a tree drawn may be a fifth taller than its kind.
    const far = Math.max(3500, 18 * L);
    const e: V3 = [Math.sin(h), Math.cos(h), 0];
    const eye = stand(far * (0.25 * e[0] + 0.97 * e[1]), far * (0.25 * e[1] - 0.97 * e[0]), p.tops_m ? 1.3 * p.tops_m + 3 : 2.2);
    const d = Math.hypot(mid[0] - eye[0], mid[1] - eye[1], mid[2] - eye[2]);
    const forward = onto(eye, add(r.at, r.nose, 0.15 * L));
    return { eye, forward, up: upright(forward), fov_deg: Math.min(40, Math.max(1.6, (2 * Math.atan((1.15 * L) / d) * 180) / Math.PI)) };
  }
  const side = norm(cross(r.nose, r.up));
  // While it points straight up any side is as good: the pad's west.
  const s: V3 = Math.hypot(...cross(r.nose, r.up)) > 0.02 ? side : norm(cross([Math.sin(h), Math.cos(h), 0], [0, 0, 1]));
  const len = hi - lo;
  if (camera === "beside") {
    // Drifting forward past it, so that the flame grows into the picture; at a parting it stays with what falls and what goes on.
    const out = 1.5 * len;
    const ahead = (0.1 + 0.25 * share) * len;
    const eye = add(add(add(r.at, r.nose, lo + ahead), s, out), norm(cross(s, r.nose)), 0.16 * out);
    const aim = add(r.at, r.nose, lo + 0.18 * len);
    const forward = onto(eye, aim);
    return { eye, forward, up: norm(add(r.nose, r.up, 0.6)), fov_deg: 58 };
  }
  if (camera === "parting") {
    // On the stage that goes on, over its own engines, from before the one under it is let go: the ring opens, that one draws
    // back against the ground, and these engines light in front of the lens.
    const next = p.plan.ascent.dropped.find((d) => t_s < d.t_s + WATCHES_S);
    const on = p.rocket.bodies.find((b) => b.kind === "stage" && b.stage === (next ? next.stage + 1 : r.s.stage)) ?? live[0]!;
    const x = on.from_m + 0.12 * (on.to_m - on.from_m);
    // Far enough out to see past the widest thing under it, a ring that flares to a stage twice as wide.
    const w = Math.max(...p.rocket.widths_m.filter(([m]) => m <= x && m > x - 1.2 * D).map(([, m]) => m), p.rocket.widths_m.filter(([m]) => m <= x).at(-1)?.[1] ?? D);
    const out = norm(cross(s, r.nose));
    const forward = norm(add([-r.nose[0], -r.nose[1], -r.nose[2]], out, -0.12));
    return { eye: add(add(r.at, r.nose, x), out, 0.62 * w), forward, up: out, fov_deg: 78 };
  }
  if (camera === "aboard") {
    // On the hull of the highest stage that burns, on the side the sky is, looking aft: the ground is under the rocket.
    const w = p.rocket.widths_m.filter(([x]) => x <= lo + 0.72 * len).at(-1)?.[1] ?? D;
    const out = norm(cross(s, r.nose));
    const eye = add(add(r.at, r.nose, lo + 0.72 * len), out, 0.5 * w + 0.9);
    const forward = norm(add([-r.nose[0], -r.nose[1], -r.nose[2]], out, 0.13));
    return { eye, forward, up: out, fov_deg: 74 };
  }
  const out = norm(cross(s, r.nose));
  // Behind and over it, looking past it down its way: the world's edge runs across the picture and the sky is over that.
  const eye = add(add(add(r.at, r.nose, lo - 0.7 * len), out, 0.62 * len), s, 0.42 * len);
  const forward = onto(eye, add(r.at, r.nose, lo + 0.4 * len));
  return { eye, forward, up: r.up, fov_deg: 50 };
}

/** Swung back, an arm lies along the tower's face. */
export const ARM_BACK_DEG = 90;
/** The arms and clamps at a second: each arm's swing back in degrees, and how far each clamp has fallen open (0 to 1).
 * The last two arms leave as the engines light and the rest as it goes, as Apollo's did; clamps let go at the release. */
export function padMoves(n: number, p: AscentPlan, t_s: number): { arms: number[]; clamps: number } {
  if (stayed(p)) return { arms: Array<number>(n).fill(0), clamps: 0 };
  const lit = p.ascent.events.find((e) => e.kind === "ignition")?.t_s ?? -6;
  return { arms: Array.from({ length: n }, (_, i) => ARM_BACK_DEG * smooth(0, 4.5, t_s - (i === n - 1 ? lit - 60 : i === 0 ? lit - 1 : -0.2))), clamps: smooth(0, 0.9, t_s) };
}
