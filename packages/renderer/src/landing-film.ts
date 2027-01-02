// The film of a landing (ship flight design 9.3, TV11 to TV13): a flown descent cut into shots. A shot is data: a
// camera, how long it holds the screen, and the mark in the flight that ends it. The marks are the flight's own (its
// peak heating, the cloud, a height, the touchdown), read from the kernel's telemetry, so the same list cuts any landing
// on any world: a shot whose mark never comes (heating with no air) is simply not in that film. A cut never skips time.
// The shots fall into a few legs, and a whole leg runs at one steady, round speed (Alex, 1 Jan 2027: "it changes speed far too often"). Pure: positions in the site's frame in metres,
// seconds of the flight; nothing here draws.
import { constant, speedStep } from "../../ui-contract/src/index.ts";
import type { DescentPlan, DescentSample, RideSample } from "../../ui-contract/src/index.ts";
import { GREEN_TUBE } from "../../ui-contract/src/index.ts";
import type { FilmLook } from "./film-take.ts";
import { handHeld, PULLS_AT, type Hand } from "./ground-hand.ts";
import { hotGlow, type Daylight } from "./hot-glow.ts";
import { passGlow } from "./ship-abilities.ts";
import { curveDrop } from "./surface-patch.ts";

type V3 = [number, number, number];

/**
 * Where a shot is seen from. `window`: aboard, looking out along the way it is going, the ship round the edge. `chase`:
 * just behind and above. `outside`: ahead and to one side, looking back. `above`: over it, the ground below. `below`: under
 * and behind it, the sky past it. `ground`:
 * from where the walk will start, watching it come down.
 */
export const FILM_CAMERAS = ["window", "chase", "outside", "above", "below", "ground"] as const;
export type FilmCamera = (typeof FILM_CAMERAS)[number];
export const FILM_CAMERA_WORDS: Record<FilmCamera, { label: string; says: string }> = {
  window: { label: "Window", says: "From aboard, looking out along the way it is going" },
  chase: { label: "Chase", says: "Just behind the craft and a little above it" },
  outside: { label: "Outside", says: "Ahead of the craft and to one side, looking back at it" },
  above: { label: "Above", says: "Over the craft, looking down past it at the ground" },
  below: { label: "Below", says: "Under the craft and behind it, looking up past it at the sky" },
  ground: { label: "Ground", says: "From beside the landing place, watching it come down" },
};

/** The ship's own screen: a green picture, bright on near black. */
export const SHIP_SCREEN = { ink: GREEN_TUBE.ink, ground: "#02140A", /** Past the edge of its curved glass. */ rim: "#010302" };

/** What ends a shot. Heights are metres above the site; heat is a share of the flight's peak. */
export type FilmMark =
  | { at: "heat-rises"; share: number }
  | { at: "heat-peaks" }
  | { at: "heat-falls"; share: number }
  /** `share`: how much of the way from that edge to the other. */
  | { at: "cloud"; edge: "top" | "base"; share?: number; else_m: number }
  | { at: "height"; m: number }
  /** So many times the height of the aurora on the way in. */
  | { at: "glow"; times: number }
  | { at: "touchdown" };

/** The legs of a way down, each flown at one steady speed from its first shot to its last. */
export type FilmLeg = "night" | "fire" | "fall" | "cloud" | "ground";

export interface FilmShot {
  id: string;
  camera: FilmCamera;
  /** Shown as the ship's own screen: the green filled Wireframe with a video picture's faults. */
  screen?: boolean;
  /** About how long it is meant to hold the screen. A leg's shots together say how fast that leg runs (`filmClock`). */
  seconds: number;
  /** The leg of the way down it opens; left out, it goes on with the one before it. */
  leg?: FilmLeg;
  until: FilmMark;
  /** Only in a film that comes out of cloud low enough to be watched from the ground (true), or only in one that does not. */
  low_cloud?: boolean;
  /** Only in a film whose way in goes down through an aurora in the dark (`cutFilm`'s `glow_m`). */
  glow?: boolean;
  /** Which of its places the camera stands in (`FILM_ANGLES`); left out, its first. */
  angle?: number;
  /** Other good ways to see this moment, for the other takes (film-take.ts). */
  looks?: readonly FilmLook[];
  /** It goes on from the shot before it with no cut to be seen. */
  runs_on?: boolean;
}
/** Without an aurora to open on, the film opens at this share of the flight's peak heating. */
export const FILM_HEAT = 0.12;
/** Cloud whose base is no higher than this over the site hides a craft until it is near enough to make out from beside the landing place, m. */
export const LOW_CLOUD_M = 3000;

/**
 * The film a landing opens with: orbit's edge, the fire, the fall, the cloud, the ground coming up. Under low cloud it is
 * swallowed as seen from outside, flies blind by the ship's own screen, and is then watched from the ground from the mist to the touchdown,
 * with no cut (Alex, 30 Dec 2026: the sound stays aboard until then). "mist" and "down" are one picture to the eye: the first only gives her fall
 * out of the grey less of the film than her burn. The long parts are cut with the view from aboard and the ship's screen.
 */
export const LANDING_FILM: readonly FilmShot[] = [
  // An aurora on the way in (Alex, 2 Jan 2027: "the whole night appraoch above the planet showing it as we dive right into it"): over it, in it, under it.
  { id: "over-glow", leg: "night", camera: "chase", angle: 2, seconds: 9, until: { at: "glow", times: 1.1 }, glow: true, looks: [{ camera: "window" }, { camera: "above", angle: 1 }] },
  { id: "in-glow", leg: "night", camera: "outside", angle: 2, seconds: 9, until: { at: "glow", times: 0.955 }, glow: true, looks: [{ camera: "window" }, { camera: "outside", angle: 1 }] },
  { id: "under-glow", leg: "night", camera: "below", seconds: 7, until: { at: "heat-rises", share: FILM_HEAT }, glow: true, looks: [{ camera: "below", angle: 1 }] },
  { id: "edge", leg: "fire", camera: "outside", seconds: 7, until: { at: "heat-rises", share: 0.72 }, looks: [{ camera: "outside", angle: 1 }, { camera: "chase" }] },
  { id: "fire", camera: "window", seconds: 5, until: { at: "heat-rises", share: 0.88 }, looks: [{ camera: "outside", angle: 2 }] },
  // Her own instruments as the hull heats (Alex, 30 Dec 2026), and back outside for the hottest moment.
  { id: "gauges", camera: "window", screen: true, seconds: 5, until: { at: "heat-rises", share: 0.97 }, looks: [{ camera: "window" }] },
  { id: "blaze", camera: "outside", seconds: 8, until: { at: "heat-falls", share: 0.9 }, looks: [{ camera: "outside", angle: 1 }, { camera: "outside", angle: 2 }] },
  { id: "plasma", camera: "window", seconds: 6, until: { at: "heat-falls", share: 0.65 }, looks: [{ camera: "window", screen: true }] },
  { id: "fall", leg: "fall", camera: "chase", seconds: 3, until: { at: "heat-falls", share: 0.4 }, looks: [{ camera: "chase", angle: 1 }, { camera: "outside", angle: 2 }] },
  { id: "screen", leg: "fall", camera: "window", screen: true, seconds: 5, until: { at: "height", m: 14000 }, looks: [{ camera: "above" }] },
  { id: "over", leg: "cloud", camera: "above", seconds: 5, until: { at: "cloud", edge: "top", else_m: 7000 }, low_cloud: false, looks: [{ camera: "above", angle: 1 }, { camera: "chase" }] },
  { id: "into", leg: "cloud", camera: "outside", seconds: 12, until: { at: "cloud", edge: "top", share: 0.35, else_m: 7000 }, low_cloud: true, looks: [{ camera: "outside", angle: 1 }, { camera: "outside", angle: 2 }, { camera: "chase", angle: 1 }] },
  { id: "cloud", leg: "cloud", camera: "window", seconds: 4, until: { at: "cloud", edge: "base", share: 0.35, else_m: 2500 }, low_cloud: true },
  { id: "final", camera: "window", screen: true, seconds: 5, until: { at: "cloud", edge: "base", share: 0.03, else_m: 2500 }, low_cloud: true },
  { id: "mist", leg: "ground", camera: "ground", seconds: 5, until: { at: "height", m: 450 }, low_cloud: true },
  { id: "down", leg: "ground", camera: "ground", seconds: 15, until: { at: "touchdown" }, low_cloud: true, runs_on: true },
  { id: "cloud", leg: "cloud", camera: "window", seconds: 6, until: { at: "cloud", edge: "base", else_m: 2500 }, low_cloud: false, looks: [{ camera: "outside" }] },
  { id: "under", camera: "chase", seconds: 6, until: { at: "height", m: 500 }, low_cloud: false, looks: [{ camera: "chase", angle: 1 }, { camera: "above" }, { camera: "outside", angle: 1 }] },
  { id: "final", leg: "ground", camera: "window", screen: true, seconds: 6, until: { at: "height", m: 100 }, low_cloud: false, looks: [{ camera: "window" }, { camera: "outside", angle: 2 }] },
  { id: "down", leg: "ground", camera: "ground", seconds: 10, until: { at: "touchdown" }, low_cloud: false },
];

/** About how long that is meant to be, seconds. */
export const FILM_S = 80;

/** The same for a craft a tower's arms take: once it nears, it is watched from the ground, from its fall on its belly to the arms. */
export const CAUGHT_FILM: readonly FilmShot[] = LANDING_FILM.filter((s) => s.id !== "final" || s.low_cloud).map((s) =>
  s.id === "mist" ? { ...s, until: { at: "height", m: 900 } } : s.id === "under" ? { ...s, until: { at: "height", m: 1100 } } : s.id === "down" ? { ...s, seconds: 20 } : s,
);

/** The same for a craft that comes in on wings: followed down to its wheels' touch, then watched from where it stops as it rolls up. */
export const RUNWAY_FILM: readonly FilmShot[] = [
  ...LANDING_FILM.map((s): FilmShot => (s.id === "down" ? { ...s, camera: "chase", until: { at: "height", m: 0 } } : s)),
  { id: "roll", leg: "ground", camera: "ground", seconds: 9, until: { at: "touchdown" } },
];

/** One shot as cut into this flight: from when to when, seconds of the flight. */
export interface FilmCut {
  shot: FilmShot;
  from_s: number;
  to_s: number;
}

/** A shot shorter than this many seconds of the flight is dropped: it would be a flash, not a picture. */
const SHORTEST_S = 2;

export interface FlownPoint {
  t_s: number;
  x: number;
  y: number;
  z: number;
}

/** An engine lights at once: nothing is drawn of its start, only a step this short so that no two samples share a second. */
const LIGHTS_S = 0.05;

/**
 * The telemetry with the engine lit when the kernel says it lit. Its samples can stand ten seconds apart, and between one
 * with no thrust and the next a straight line would burn a flame for seconds before there is one.
 */
function litOnTime(tel: DescentSample[], lit_s: number | undefined): DescentSample[] {
  const i = tel.findIndex((s) => s.thrust > 0);
  if (lit_s === undefined || i < 1 || !(tel[i - 1]!.t_s <= lit_s && lit_s + LIGHTS_S < tel[i]!.t_s)) return tel;
  const at = (t_s: number) => telemetryAt(tel, t_s);
  const dark = tel[i - 1]!.t_s < lit_s ? [{ ...at(lit_s), phase: tel[i - 1]!.phase, thrust: 0 }] : [];
  return [...tel.slice(0, i), ...dark, { ...at(lit_s + LIGHTS_S), thrust: tel[i]!.thrust }, ...tel.slice(i)];
}

/** Below this over the site the flight is seen from near by, and its samples are joined by the speeds they state, m. */
const NEAR_M = 3000;
/** The cubic through two heights `rise` apart, `dt` seconds apart, with a speed at each end: its height over the first and its speed at a share `f` of the way. Held so it never turns back. */
function eased(rise: number, dt: number, v0: number, v1: number, f: number): [number, number] {
  const mean = rise / dt;
  const held = (v: number) => (v * mean > 0 ? Math.sign(mean) * Math.min(Math.abs(v), 3 * Math.abs(mean)) : 0);
  const [a, b] = [held(v0), held(v1)];
  const g = 1 - f;
  return [rise * f * f * (3 - 2 * f) + dt * f * g * (a * g - b * f), 6 * f * g * mean + a * g * (1 - 3 * f) + b * f * (3 * f - 2)];
}
/** With the moment its engine lights among the samples: until then it falls on as it was falling, and only from there is it slowed. */
function withLighting(tel: DescentSample[], lit_s: number | undefined): DescentSample[] {
  const i = tel.findIndex((s) => s.thrust > 0);
  const [before, a, b] = [tel[i - 2], tel[i - 1], tel[i]];
  if (lit_s === undefined || !a || !b || !(lit_s > a.t_s + 0.05 && lit_s < b.t_s - 0.05) || a.altitude_m > NEAR_M) return tel;
  const dt = lit_s - a.t_s;
  const on = (of: (s: DescentSample) => number) => (before && a.t_s > before.t_s ? of(a) + ((of(a) - of(before)) / (a.t_s - before.t_s)) * dt : of(a));
  const vertical_m_s = on((s) => s.vertical_m_s);
  const flat = Math.max(0, on(alongGround));
  const altitude_m = a.altitude_m + ((a.vertical_m_s + vertical_m_s) / 2) * dt;
  const downrange_km = a.downrange_km + ((alongGround(a) + flat) / 2) * (dt / 1000);
  // Not where the samples leave no room for it.
  if (!(altitude_m > b.altitude_m && downrange_km <= b.downrange_km + 1e-3)) return tel;
  return [...tel.slice(0, i), { ...a, t_s: lit_s, altitude_m, vertical_m_s, downrange_km: Math.min(downrange_km, b.downrange_km), speed_m_s: Math.hypot(vertical_m_s, flat) }, ...tel.slice(i)];
}
const alongGround = (s: DescentSample) => Math.sqrt(Math.max(0, s.speed_m_s ** 2 - s.vertical_m_s ** 2));

/**
 * The last of the flight, its samples (up to ten seconds apart) joined by a curve that keeps the speed each one states. By straight lines
 * between them a craft came down at one steady speed all through its burn and stopped dead on the pad (30 Dec 2026).
 */
function slowedAsStated(tel: DescentSample[], lit_s: number | undefined): DescentSample[] {
  return withLighting(tel, lit_s).flatMap((b, i, all) => {
    const a = all[i - 1];
    const dt = a ? b.t_s - a.t_s : 0;
    if (!a || !(dt > 0.5) || a.altitude_m > NEAR_M) return [b];
    const n = Math.ceil(dt / 0.25);
    return [
      ...Array.from({ length: n - 1 }, (_, k) => {
        const f = (k + 1) / n;
        const [down, vertical_m_s] = eased(b.altitude_m - a.altitude_m, dt, a.vertical_m_s, b.vertical_m_s, f);
        const [along, over] = eased((b.downrange_km - a.downrange_km) * 1000, dt, alongGround(a), alongGround(b), f);
        const mid = telemetryAt([a, b], a.t_s + dt * f);
        if (lit_s !== undefined && a.thrust === 0 && b.thrust > 0) mid.thrust = mid.t_s > lit_s ? b.thrust : 0;
        return { ...mid, altitude_m: a.altitude_m + down, vertical_m_s, downrange_km: a.downrange_km + along / 1000, speed_m_s: Math.hypot(vertical_m_s, over) };
      }),
      b,
    ];
  });
}

/** What a landing's engine has to work against, and what it can give at full, m/s² of the craft's own mass. */
export interface LandingEngine {
  gravity_m_s2: number;
  full_m_s2: number;
}

/** The flight's telemetry, its engine lit on time, ended where the flight ended: the kernel's samples stop short of the touchdown by up to a step. */
export function toTouchdown(d: DescentPlan["descent"], engine: LandingEngine | null = null): DescentSample[] {
  const tel = d.telemetry;
  const lit_s = d.events.find((e) => e.kind === "burn")?.t_s;
  const last = tel[tel.length - 1];
  const whole = (all: DescentSample[]) => litOnTime(slowedAsStated(all, lit_s), lit_s);
  // What the engine gives where the kernel says nothing of it: weight, and the slowing left to do from here, less what the air still holds.
  const push = (from: DescentSample, steady_m_s: number) => (s: DescentSample): number => {
    if (!engine) return last!.thrust || 1;
    const slows = (from.vertical_m_s ** 2 - d.outcome.touchdown_m_s ** 2) / (2 * Math.max(1, from.altitude_m));
    const air = engine.gravity_m_s2 * Math.min(1, (s.vertical_m_s / steady_m_s) ** 2);
    return Math.min(1, Math.max(0.05, (engine.gravity_m_s2 + Math.max(0, slows) - air) / engine.full_m_s2));
  };
  const end = d.outcome.duration_s;
  // It never came down: the film ends with it where the kernel's last sample has it, still up there.
  if (d.outcome.result === "still-descending") return whole(tel);
  if (!last || !(end > last.t_s + 0.05) || !(last.altitude_m > 0)) return whole(tel);
  const down: DescentSample = { ...last, t_s: end, altitude_m: 0, speed_m_s: d.outcome.touchdown_m_s, vertical_m_s: -d.outcome.touchdown_m_s, downrange_km: d.outcome.downrange_km, heat_w_cm2: 0 };
  if (lit_s === undefined || !(lit_s < end)) return whole([...tel, down]);
  // Burning already at the last sample: on from what that says. Lit after it: the whole burn is worked out (30 Dec 2026: it had no flame).
  if (last.thrust > 0) return whole([...tel, engine ? { ...down, thrust: push(last, Infinity)(down) } : down]);
  const all = whole([...tel, { ...down, phase: "powered", thrust: 1 }]);
  const lit = telemetryAt(all, lit_s);
  const share = push(lit, Math.max(1, Math.abs(lit.vertical_m_s)));
  return all.map((s) => (s.t_s > lit_s ? { ...s, phase: "powered", thrust: share(s) } : s));
}

/** The first sample of the film: in reach of the ground laid for it, and once the air has begun to heat the craft. */
export function filmStart(tel: readonly DescentSample[], radius_m: number, glow_m: number | null = null): number {
  // With an aurora to come down through it opens over it.
  if (glow_m) return Math.max(0, Math.min(tel.findIndex((s) => s.altitude_m <= GLOW_FROM * glow_m), tel.length - 2));
  const end = tel[tel.length - 1]?.downrange_km ?? 0;
  const peak = tel.reduce((a, s) => Math.max(a, s.heat_w_cm2), 0);
  const i = tel.findIndex((s) => (end - s.downrange_km) * 1000 <= FILM_REACH * radius_m && (peak <= 0 || s.heat_w_cm2 >= FILM_HEAT * peak));
  return Math.max(0, Math.min(i < 0 ? 0 : i, tel.length - 2));
}
/** The film opens within this many of the world's radii of the site, along the ground, and at a share of its peak heating (`FILM_HEAT`). */
export const FILM_REACH = 0.3;
/** With an aurora on the way in the film opens this many times as high as it glows. */
export const GLOW_FROM = 1.35;

/** An aurora bright enough to open a film on lights the ground under it by this many lux at least: about a clear moonless night's. */
const GLOW_LUX = 1e-3;
/**
 * The height an aurora glows at where the way in goes down through it in the dark, or null where it meets none worth filming.
 * `lit`: the light it throws on the ground under a point of the track, lux (none by day).
 */
export function glowOnWay(track: readonly FlownPoint[], radius_m: number, glow_m: number, lit: (up: V3) => number): number | null {
  if (!(glow_m > 0)) return null;
  const near = track.filter((p) => {
    const h = Math.hypot(p.x, p.y, p.z + radius_m) - radius_m;
    return h <= GLOW_FROM * glow_m && h >= 0.8 * glow_m;
  });
  return near.some((p) => lit(upAt([p.x, p.y, p.z], radius_m)) >= GLOW_LUX) ? glow_m : null;
}

/** The seconds of the flight at which a quantity crosses a value between samples `from` and the end, or null. */
function crosses(tel: readonly DescentSample[], from: number, of: (s: DescentSample) => number, value: number, down: boolean): number | null {
  for (let i = Math.max(1, from + 1); i < tel.length; i++) {
    const a = of(tel[i - 1]!);
    const b = of(tel[i]!);
    if (down ? a > value && b <= value : a < value && b >= value) return tel[i - 1]!.t_s + (tel[i]!.t_s - tel[i - 1]!.t_s) * ((value - a) / (b - a));
  }
  return null;
}

/** When a mark comes in this flight, seconds, or null when it never does. `cloud`: its edges, metres above the site. */
export function markAt(m: FilmMark, tel: readonly DescentSample[], from: number, cloud: { top_m: number; base_m: number } | null, glow_m: number | null = null): number | null {
  const end = tel[tel.length - 1]!.t_s;
  if (m.at === "touchdown") return end;
  if (m.at === "height") return crosses(tel, from, (s) => s.altitude_m, m.m, true);
  if (m.at === "glow") return glow_m ? crosses(tel, from, (s) => s.altitude_m, m.times * glow_m, true) : null;
  if (m.at === "cloud") {
    const [edge, other] = m.edge === "top" ? [cloud?.top_m, cloud?.base_m] : [cloud?.base_m, cloud?.top_m];
    return crosses(tel, from, (s) => s.altitude_m, edge === undefined ? m.else_m : edge + (m.share ?? 0) * (other! - edge), true);
  }
  let hot = from;
  for (let i = from; i < tel.length; i++) if (tel[i]!.heat_w_cm2 > tel[hot]!.heat_w_cm2) hot = i;
  const peak = tel[hot]!.heat_w_cm2;
  if (!(peak >= FILM_GLOWS_W_CM2)) return null;
  if (m.at === "heat-peaks") return tel[hot]!.t_s;
  if (m.at === "heat-rises") return crosses(tel.slice(0, hot + 1), from, (s) => s.heat_w_cm2, m.share * peak, false);
  return crosses(tel, hot, (s) => s.heat_w_cm2, m.share * peak, true);
}
/** Below this peak heating nothing glows, so the shots of the fire are not in the film (a face at 1 W/cm² settles near 660 K). */
export const FILM_GLOWS_W_CM2 = 1;

/** The shots as they fall in this flight, end to end from the film's first sample to the touchdown. */
export function cutFilm(shots: readonly FilmShot[], tel: readonly DescentSample[], from: number, cloud: { top_m: number; base_m: number } | null, glow_m: number | null = null): FilmCut[] {
  if (tel.length < 2) return [];
  const out: FilmCut[] = [];
  let at = tel[from]!.t_s;
  const low = !!cloud && cloud.base_m <= LOW_CLOUD_M;
  for (const shot of shots) {
    if ((shot.low_cloud !== undefined && shot.low_cloud !== low) || (shot.glow && !glow_m)) continue;
    const t = markAt(shot.until, tel, from, cloud, glow_m);
    if (t === null || t - at < SHORTEST_S) continue;
    out.push({ shot, from_s: at, to_s: t });
    at = t;
  }
  // Whatever the marks left at the end belongs to the last shot in.
  const end = tel[tel.length - 1]!.t_s;
  const last = out[out.length - 1];
  if (!last) return [{ shot: shots[shots.length - 1] ?? LANDING_FILM[LANDING_FILM.length - 1]!, from_s: at, to_s: end }];
  last.to_s = end;
  return out;
}

/** The film's clock: at each moment `t_s` of the flight, how far through the film (0 to 1). */
export interface FilmClock {
  t_s: number[];
  u: number[];
  /** How long it plays at its own pace, seconds. */
  length_s: number;
}
/** Past this many times life a leg is a fast forward: it is silent. Slower than that she is still heard. */
export const FORWARD_PAST = 10;
/**
 * The clock of a film's cuts. Every leg runs at one steady speed, a round one that can be read off a corner (`speedStep`), the
 * nearest to what its shots ask for together, and never slower than life. Until 1 January 2027 each shot had its share of a
 * minute and the ground's apparent motion set the speed inside it: 26 changes of speed in one landing.
 * `stretch`: how much longer than its shots ask for the film is wanted.
 */
export function filmClock(track: readonly FlownPoint[], cuts: readonly FilmCut[], stretch = 1): FilmClock {
  const legs: { from_s: number; to_s: number; seconds: number; leg: FilmLeg | undefined }[] = [];
  for (const c of cuts) {
    const on = legs[legs.length - 1];
    if (on && (c.shot.leg === undefined || c.shot.leg === on.leg)) ((on.to_s = c.to_s), (on.seconds += c.shot.seconds));
    else legs.push({ from_s: c.from_s, to_s: c.to_s, seconds: c.shot.seconds, leg: c.shot.leg });
  }
  // With nothing to cut it is flown as it happens.
  if (!legs.length) legs.push({ from_s: track[0]?.t_s ?? 0, to_s: track[track.length - 1]?.t_s ?? 0, seconds: Infinity, leg: undefined });
  const long = legs.map((l) => (l.to_s - l.from_s) / speedStep((l.to_s - l.from_s) / (l.seconds * stretch)));
  const length_s = long.reduce((a, b) => a + b, 0) || 1;
  const clock: FilmClock = { t_s: [legs[0]!.from_s], u: [0], length_s };
  let done = 0;
  legs.forEach((l, i) => ((done += long[i]!), clock.t_s.push(l.to_s), clock.u.push(done / length_s)));
  clock.u[clock.u.length - 1] = 1;
  return clock;
}

/** `b` read at `a` = `x` along two rising lists. */
function along(a: readonly number[], b: readonly number[], x: number): number {
  if (!(x > a[0]!)) return b[0]!;
  let [lo, hi] = [0, a.length - 1];
  if (x >= a[hi]!) return b[hi]!;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (a[m]! <= x) lo = m;
    else hi = m;
  }
  const d = a[hi]! - a[lo]!;
  return d > 0 ? b[lo]! + ((x - a[lo]!) / d) * (b[hi]! - b[lo]!) : b[hi]!;
}
export const filmTime = (c: FilmClock, u: number): number => along(c.u, c.t_s, u);
export const filmPlace = (c: FilmClock, t_s: number): number => along(c.t_s, c.u, t_s);

/**
 * The film played on by `dt_s` seconds of watching. `pace` 0 stands still, 1 is the film's own pace (`length_s` from
 * end to end) and between them the flight's clock runs from its true rate up to the film's, by equal ratios. The film
 * never runs the flight slower than it happens.
 */
export function playOn(c: FilmClock, u: number, dt_s: number, length_s: number, pace: number): number {
  if (!(pace > 0) || !(dt_s > 0)) return u;
  let left = dt_s;
  // Steps short enough that a slow frame lands where many quick ones would.
  while (left > 1e-9 && u < 1) {
    const dt = Math.min(0.05, left);
    left -= dt;
    const t = filmTime(c, u);
    const film = Math.max(1, (filmTime(c, Math.min(1, u + dt / length_s)) - t) / dt);
    const rate = Math.pow(film, Math.min(1, pace));
    u = Math.min(1, Math.max(u, filmPlace(c, t + rate * dt)));
  }
  return u;
}
/** How fast the flight's clock is running against life at this moment of the film, at a pace. */
export function playRate(c: FilmClock, u: number, length_s: number, pace: number): number {
  if (!(pace > 0)) return 0;
  // The stretch it is in now, not what comes after it: read ahead, the last pictures before a change had neither's speed.
  const next = c.u.findIndex((x) => x > u + 1e-9);
  const i = next < 0 ? c.u.length - 1 : Math.max(1, next);
  const over = (c.u[i]! - c.u[i - 1]!) * length_s;
  return Math.pow(Math.max(1, over > 0 ? (c.t_s[i]! - c.t_s[i - 1]!) / over : 1), Math.min(1, pace));
}

/** The cut on at a second of the flight, and how far through it (0 to 1). */
export function cutAt(cuts: readonly FilmCut[], t_s: number): { cut: FilmCut; share: number } | null {
  const c = cuts.find((x) => t_s < x.to_s) ?? cuts[cuts.length - 1];
  return c ? { cut: c, share: Math.min(1, Math.max(0, (t_s - c.from_s) / Math.max(1e-6, c.to_s - c.from_s))) } : null;
}
/**
 * How far through its shot a camera is, at `u` of the film: the film's own cut's share, or, for a camera held all the way
 * down, the whole film's. (Given the cut's, a held Outside swung 20 degrees in one picture at every cut the film would
 * have made: 27 Dec 2026.)
 */
export const shotShare = (choice: string, cut: { share: number } | null, u: number): number => (choice === "film" ? (cut?.share ?? 0) : u);

/** The ground's own camera stays on her this long once she is down, seconds, while her engines wind down. */
export const RESTS_S = 4;
export const WINDS_DOWN_S = 0.7;
/** What is left of the flame this long after touchdown, 0 to 1. */
export const windsDown = (rested_s: number): number => {
  const t = Math.min(1, Math.max(0, rested_s / WINDS_DOWN_S));
  return 1 - t * t * (3 - 2 * t);
};

/**
 * How far the hand on the ground's camera has got at `u` of a film `length_s` long: since the camera came on (in the
 * film's own cut of it, or from the start where it is held all the way down) and since the craft was low enough to pull
 * back for. `size_m`: the craft's own size.
 */
export function handAt(c: FilmClock, cuts: readonly FilmCut[], tel: readonly DescentSample[], u: number, length_s: number, size_m: number, held: boolean): { on_t_s: number; since_s: number; pull_s: number } {
  let on = c.t_s[0]!;
  if (!held) {
    const t = filmTime(c, u);
    let k = cuts.findIndex((x) => t < x.to_s);
    if (k < 0) k = cuts.length - 1;
    while (k > 0 && cuts[k - 1]!.shot.camera === cuts[k]?.shot.camera) k--;
    on = cuts[k]?.from_s ?? on;
  }
  const low = crosses(tel, 0, (s) => s.altitude_m, PULLS_AT * size_m, true);
  return { on_t_s: on, since_s: (u - filmPlace(c, on)) * length_s, pull_s: (u - (low === null ? 1 : filmPlace(c, low))) * length_s };
}

/** Where the craft is at a second of the flight (between samples in a straight line). */
export function flownAt(track: readonly FlownPoint[], t_s: number): FlownPoint {
  const i = track.findIndex((p) => p.t_s >= t_s);
  if (i === 0) return track[0]!;
  if (i < 0) return track[track.length - 1]!;
  const a = track[i - 1]!;
  const b = track[i]!;
  const f = b.t_s > a.t_s ? (t_s - a.t_s) / (b.t_s - a.t_s) : 1;
  return { t_s, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f };
}
/** The telemetry at a second of the flight. */
export function telemetryAt(tel: readonly DescentSample[], t_s: number): DescentSample {
  const i = tel.findIndex((s) => s.t_s >= t_s);
  if (i <= 0) return tel[i < 0 ? tel.length - 1 : 0]!;
  const a = tel[i - 1]!;
  const b = tel[i]!;
  const f = b.t_s > a.t_s ? (t_s - a.t_s) / (b.t_s - a.t_s) : 1;
  const mix = (p: number, q: number) => p + (q - p) * f;
  return {
    t_s,
    altitude_m: mix(a.altitude_m, b.altitude_m),
    speed_m_s: mix(a.speed_m_s, b.speed_m_s),
    vertical_m_s: mix(a.vertical_m_s, b.vertical_m_s),
    downrange_km: mix(a.downrange_km, b.downrange_km),
    decel_g: mix(a.decel_g, b.decel_g),
    heat_w_cm2: mix(a.heat_w_cm2, b.heat_w_cm2),
    phase: b.phase,
    thrust: mix(a.thrust, b.thrust),
    ...(b.nose_up_deg !== undefined ? { nose_up_deg: mix(a.nose_up_deg ?? b.nose_up_deg, b.nose_up_deg) } : {}),
  };
}

/** The part of the way down a flight is in, in a word. The kernel calls all of it "entry" until an engine or a parachute
 * takes over; once the air no longer heats her, a craft still gliding is on her descent. */
export function legOf(tel: readonly DescentSample[], now: DescentSample): string {
  if (now.phase !== "entry") return now.phase;
  const hottest = tel.reduce((a, b) => (b.heat_w_cm2 > a.heat_w_cm2 ? b : a), tel[0] ?? now);
  return now.t_s > hottest.t_s && now.heat_w_cm2 < COOL * hottest.heat_w_cm2 ? "descent" : now.phase;
}
/** Heating under this share of the flight's most is no entry any more: a word on a screen, authored. */
const COOL = 0.01;

const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Straight up from the world's middle over a point of the site's frame. */
export const upAt = (p: readonly [number, number, number], radius_m: number): V3 => norm([p[0], p[1], p[2] + radius_m]);

/**
 * Which way the craft's top points: it falls base first, its shield or its engines into the wind, and stands upright
 * once it is slow enough to stand on the ground. A belly lander leans back from that by the lift it flies on (`lift_to_drag`).
 */
export function craftUp(velocity: V3, up: V3, lift_to_drag = 0): V3 {
  const speed = Math.hypot(...velocity);
  const w = smooth(2, 25, speed);
  let back = norm([-velocity[0], -velocity[1], -velocity[2]]);
  if (lift_to_drag > 0 && speed > 0) {
    // A flat belly held at an angle a to the wind lifts by 1/tan a of its drag; it flattens out as it slows to land.
    const lean = Math.atan(lift_to_drag) * smooth(120, 500, speed);
    const along = up[0] * back[0] + up[1] * back[1] + up[2] * back[2];
    const lift: V3 = [up[0] - along * back[0], up[1] - along * back[1], up[2] - along * back[2]];
    if (Math.hypot(...lift) > 1e-3) {
      const l = norm(lift);
      back = norm([0, 1, 2].map((k) => back[k]! * Math.cos(lean) + l[k]! * Math.sin(lean)) as V3);
    }
  }
  return norm([up[0] + (back[0] - up[0]) * w, up[1] + (back[1] - up[1]) * w, up[2] + (back[2] - up[2]) * w]);
}

/** Which way a winged craft's nose points: `nose_up_deg` above the wind it meets, as the kernel flies it; level, along `heading`, as it stands. */
export function gliderNose(velocity: V3, up: V3, heading: V3, nose_up_deg: number): V3 {
  const wind = norm(Math.hypot(...velocity) > 0.5 ? velocity : heading);
  const along = up[0] * wind[0] + up[1] * wind[1] + up[2] * wind[2];
  const lift = norm([up[0] - along * wind[0], up[1] - along * wind[1], up[2] - along * wind[2]]);
  const a = (nose_up_deg * Math.PI) / 180;
  return norm([0, 1, 2].map((k) => wind[k]! * Math.cos(a) + lift[k]! * Math.sin(a)) as V3);
}

/** How far a craft that falls belly first has turned onto its tail: 0 on its belly, 1 upright. Its engines light and swing it: the same steady push one way, then the other, as the kernel flies (`sse.flight.turned_so_far`). */
export const flipTurn = (t_s: number, lit_s: number | null, turn_s: number): number => {
  if (lit_s === null || t_s <= lit_s) return 0;
  const x = Math.min(1, (t_s - lit_s) / Math.max(0.1, turn_s));
  return x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x);
};

/**
 * The same for a craft that falls on its belly and lands on its tail (a lander's `flip`): on its belly its length lies
 * across the wind, nose ahead and a little raised by the lift it flies on, and flat once it only falls; then it swings
 * upright by `turned`. `heading` is the way it goes over the ground.
 */
export function flipUp(velocity: V3, up: V3, heading: V3, lift_to_drag: number, turned: number): V3 {
  const tail = craftUp(velocity, up);
  const speed = Math.hypot(...velocity);
  if (turned >= 1 || !(speed > 0)) return tail;
  const wind = norm(velocity);
  const over: V3 = [heading[0] + up[0], heading[1] + up[1], heading[2] + up[2]];
  const along = over[0] * wind[0] + over[1] * wind[1] + over[2] * wind[2];
  const across = norm([over[0] - along * wind[0], over[1] - along * wind[1], over[2] - along * wind[2]]);
  const lean = Math.atan(lift_to_drag) * smooth(120, 500, speed);
  const belly = norm([0, 1, 2].map((k) => across[k]! * Math.cos(lean) + wind[k]! * Math.sin(lean)) as V3);
  // Along the arc from the one to the other.
  const cos = Math.min(1, Math.max(-1, belly[0] * tail[0] + belly[1] * tail[1] + belly[2] * tail[2]));
  const arc = Math.acos(cos);
  const sin = Math.sin(arc);
  if (sin < 1e-4) return turned > 0.5 ? tail : belly;
  const [a, b] = [Math.sin((1 - turned) * arc) / sin, Math.sin(turned * arc) / sin];
  return norm([0, 1, 2].map((k) => belly[k]! * a + tail[k]! * b) as V3);
}

/** A point on a craft flying with its top along `top`: so far toward its nose and so far up from its base, metres. */
export function onCraft(at: V3, heading: V3, top: V3, ahead_m: number, up_m: number): V3 {
  const along = heading[0] * top[0] + heading[1] * top[1] + heading[2] * top[2];
  const nose = norm([heading[0] - along * top[0], heading[1] - along * top[1], heading[2] - along * top[2]]);
  return [0, 1, 2].map((k) => at[k]! + nose[k]! * ahead_m + top[k]! * up_m) as V3;
}

export interface FilmView {
  eye: V3;
  forward: V3;
  up: V3;
  fov_deg: number;
}
export interface FilmPlace {
  /** The craft's base, its height and the way it is heading over the ground (unit, level). */
  at: V3;
  height_m: number;
  /** How far over its base its middle is, metres; absent: half its height. */
  mid_m?: number;
  /** Where its windscreen is, for a craft whose own hull would fill the view from over it; absent: over the middle. */
  windscreen?: V3;
  heading: V3;
  radius_m: number;
  /** Where the walk starts beside the landing place, at eye height. */
  stand: V3;
  /** Who holds the ground's own camera, and how far they are through the shot (ground-hand.ts). */
  hand?: Hand;
  /** The drawn ground's height at a point (NaN where none is drawn). */
  ground: (x: number, y: number) => number;
}

/** The window looks this far below the horizon, degrees: the horizon in the upper part, the ground under it. */
const WINDOW_DOWN_DEG = 9;
/** Chase, outside, above and below stand off by these many of the craft's heights: along its heading, to its right, up. The first of each is the one a held camera has. */
export const FILM_ANGLES: Record<"chase" | "outside" | "above" | "below", readonly V3[]> = {
  chase: [[-3.1, 0.9, 1.5], [-3.1, -1.1, 0.7], [-4.6, 1.1, 1.2]],
  outside: [[2.4, 1.7, 0.15], [2.4, -1.7, 0.35], [0.5, 3, 0.1]],
  above: [[-1.4, 0.5, 5.2], [-2.8, -0.7, 4.6]],
  below: [[-3.2, 1.2, -0.85], [-2.7, -1.4, -1.2]],
};
/** How far the outside camera drifts round over its shot, radians. */
const DRIFT = 0.35;

/** A shot's camera at a moment; `share` is how far through the shot, `angle` which of its places it stands in. */
export function filmView(camera: FilmCamera, p: FilmPlace, share: number, angle = 0): FilmView {
  const up = upAt(p.at, p.radius_m);
  const right = norm(cross(p.heading, up));
  const ahead = norm(cross(up, right));
  const H = p.height_m;
  const add = (o: V3): V3 => [0, 1, 2].map((k) => p.at[k]! + ahead[k]! * o[0] + right[k]! * o[1] + up[k]! * o[2]) as V3;
  const clear = (e: V3, by: number): V3 => {
    const g = p.ground(e[0], e[1]);
    const floor = Number.isFinite(g) ? g - curveDrop(Math.hypot(e[0], e[1]), p.radius_m) + by : -Infinity;
    return [e[0], e[1], Math.max(e[2], floor)];
  };
  const mid = add([0, 0, p.mid_m ?? 0.5 * H]);
  if (camera === "window") {
    const eye = p.windscreen ? clear(p.windscreen, 1.5) : clear(add([0, 0, 0.75 * H]), 0.5 * H);
    const alt = Math.max(0, Math.hypot(eye[0], eye[1], eye[2] + p.radius_m) - p.radius_m);
    const down = Math.acos(p.radius_m / (p.radius_m + alt)) + (WINDOW_DOWN_DEG * Math.PI) / 180;
    return { eye, forward: norm([0, 1, 2].map((k) => ahead[k]! * Math.cos(down) - up[k]! * Math.sin(down)) as V3), up, fov_deg: 60 };
  }
  if (camera === "ground") return handHeld(p.stand, mid, H, p.hand);
  const r = FILM_ANGLES[camera][angle] ?? FILM_ANGLES[camera][0]!;
  const turn = camera === "outside" ? DRIFT * (share - 0.5) : 0;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const eye = clear(add([(r[0] * c - r[1] * s) * H, (r[0] * s + r[1] * c) * H, (r[2] + 0.5) * H]), 0.3 * H);
  const forward = norm([mid[0] - eye[0], mid[1] - eye[1], mid[2] - eye[2]]);
  return { eye, forward, up: camera === "above" ? ahead : up, fov_deg: 50 };
}

/** How the craft rides at a second of the flight, between the kernel's lines (one for each of its telemetry's); still where it was never asked. */
export function rideAt(ride: readonly RideSample[] | undefined, tel: readonly DescentSample[], t_s: number): RideSample {
  const n = Math.min(ride?.length ?? 0, tel.length);
  if (!ride || !n) return { gust_m_s: 0, rock_deg: 0, swing_s: 0, jolt_g: 0, load: 0, load_jolt: 0 };
  const i = tel.findIndex((s) => s.t_s >= t_s);
  if (i === 0) return ride[0]!;
  if (i < 0 || i >= n) return ride[n - 1]!;
  const [a, b] = [ride[i - 1]!, ride[i]!];
  const [from, to] = [tel[i - 1]!.t_s, tel[i]!.t_s];
  const f = to > from ? (t_s - from) / (to - from) : 1;
  const mix = (p: number, q: number) => p + (q - p) * f;
  return { gust_m_s: mix(a.gust_m_s, b.gust_m_s), rock_deg: mix(a.rock_deg, b.rock_deg), swing_s: mix(a.swing_s, b.swing_s), jolt_g: mix(a.jolt_g, b.jolt_g), load: mix(a.load, b.load), load_jolt: mix(a.load_jolt, b.load_jolt) };
}

/** An uneven swing about nothing, its root mean square 1: three sines that never line up again. */
const uneven = (x: number, ph: number): number => Math.sqrt(2 / 3) * (Math.sin(x + ph) + Math.sin(0.618 * x + 2.4 * ph) + Math.sin(1.414 * x + 4.1 * ph));

/**
 * The craft's pitch and roll now, radians, from how it rides and how far through its swings it is (`swung`, radians,
 * summed by the caller as `watched / swing_s`, so a swing keeps its pace however fast the film plays).
 */
export function rockNow(r: RideSample, swung: number): { pitch: number; roll: number } {
  const a = ((r.rock_deg * Math.PI) / 180) * Math.SQRT1_2;
  return { pitch: a * uneven(swung, 0.7), roll: a * uneven(0.87 * swung, 2.9) };
}

/** A direction carried round with a craft pitched (nose up) and rolled (right side down) by small angles. */
export function rocked(v: V3, heading: V3, top: V3, rock: { pitch: number; roll: number }): V3 {
  const right = norm(cross(heading, top));
  const nose = cross(top, right);
  const turn = (p: V3, axis: V3, a: number): V3 => {
    const [c, s, d] = [Math.cos(a), Math.sin(a), axis[0] * p[0] + axis[1] * p[1] + axis[2] * p[2]];
    const x = cross(axis, p);
    return [0, 1, 2].map((k) => p[k]! * c + x[k]! * s + axis[k]! * d * (1 - c)) as V3;
  };
  return turn(turn(v, right, rock.pitch), nose, rock.roll);
}

/** The hull's load at this second of watching: the steady share of its limits and the jolts about it. */
export const loadNow = (r: RideSample, watched_s: number): number => Math.max(0, r.load + r.load_jolt * uneven(2 * Math.PI * 1.3 * watched_s, 1.9));

/** The jolts as a rattle of the view, radians right and up, at a second of watching. */
export function filmShake(jolt_g: number, watched_s: number): [number, number] {
  const a = SHAKE_A_G * Math.min(3, Math.max(0, jolt_g));
  if (!(a > 0)) return [0, 0];
  const w = (f: number, ph: number) => Math.sin(2 * Math.PI * f * watched_s + ph);
  return [a * (0.5 * w(2.3, 0.4) + 0.3 * w(5.9, 2.1) + 0.2 * w(11.3, 4.2)), a * (0.5 * w(1.9, 1.3) + 0.3 * w(6.7, 0.2) + 0.2 * w(12.7, 3.3))];
}
/** Radians the view swings for each g of jolt: how a seat and a mount give (fudge register, FILM-shake). */
export const SHAKE_A_G = 0.015;

/** Diamond gates ahead on the plan (TV11), one about every two seconds of watching: where each is and how far off in watching. */
export function gatesAhead(track: readonly FlownPoint[], c: FilmClock, u: number, length_s: number, pace: number, n = 7): { at: V3; in_s: number }[] {
  if (track.length < 2) return [];
  const t = filmTime(c, u);
  // Stopped, they stand where the film's own pace would set them.
  const step = GATE_EVERY_S * playRate(c, u, length_s, pace || 1);
  const out: { at: V3; in_s: number }[] = [];
  const end = track[track.length - 1]!.t_s;
  for (let k = Math.floor(t / step) + 1; out.length < n && k * step <= end; k++) {
    const p = flownAt(track, k * step);
    out.push({ at: [p.x, p.y, p.z], in_s: ((k * step - t) / step) * GATE_EVERY_S });
  }
  return out;
}
export const GATE_EVERY_S = 2;

/** What of the craft gives light at a moment: linear RGB radiance in the surface's units (a white face in full daylight is 1/π). */
export interface CraftLight {
  face: V3;
  sheath: V3;
  flame: V3;
  /** The hot face's temperature, K. */
  face_k: number;
}
/**
 * The craft's own light: its face at radiative balance with the kernel's heating (ship-abilities.ts `passGlow`), glowing
 * by its heat against the star's daylight here, and the thin glowing air round it, a small share as bright as the face
 * and of its colour. The flame is a share of an 1,800 K sooty one's light, by the thrust. The two shares are picture
 * choices (fudge register, FILM-craft).
 */
export function craftLight(heat_w_cm2: number, thrust: number, star: Daylight | null, exhaust: Exhaust = "sooty"): CraftLight {
  const face_k = passGlow(heat_w_cm2 * 1e4, FACE_EMISSIVITY).shield_k;
  const seen = (t_k: number, share: number) => heatSeen(t_k, star).map((v) => v * share) as V3;
  const f = FLAMES[exhaust];
  const lit = thrust > 0 ? seen(f.k, f.share * thrust) : ([0, 0, 0] as V3);
  const y = 0.2126 * lit[0] + 0.7152 * lit[1] + 0.0722 * lit[2];
  return { face: seen(face_k, 1), sheath: seen(face_k, SHEATH_SHARE), flame: f.tint ? [y * f.tint[0], y * f.tint[1], y * f.tint[2]] : lit, face_k };
}
/** An engine's bell at full push, its mean over the wall, K; and how fast it cools once the flame is out: by its glow
 * alone, a thin metal wall that holds this much, J/m²/K, and sheds from a little over one side. Fudge register, F-TV13-bells. */
export const BELL_K = 1300;
const BELL_HOLDS = 5000;
const BELL_SHEDS = 1.04;
/** Per second, at that heat. */
export const BELL_COOLS = (3 * BELL_SHEDS * constant("sigma_SB") * BELL_K ** 3) / BELL_HOLDS;
/** Seconds a bell takes to come up to its heat. */
const BELL_WARMS_S = 1.5;
/** How hot the bells are, K: at `thrust` since they were lit, then `out_s` after the flame went out. */
export function bellNow(thrust: number, lit_s: number, out_s: number): number {
  if (!(thrust > 0) || !(lit_s > 0)) return 0;
  const k = BELL_K * Math.min(1, thrust * (1 - Math.exp(-lit_s / BELL_WARMS_S))) ** 0.25;
  // Losing heat as its fourth power, its temperature goes as the inverse cube root of the time.
  return k / Math.cbrt(1 + BELL_COOLS * (k / BELL_K) ** 3 * Math.max(0, out_s));
}
/** What a face at `t_k` glows with, in the surface's units, against the star's daylight here. */
export const heatSeen = (t_k: number, star: Daylight | null): V3 => {
  const g = hotGlow(t_k, star);
  if (!g) return [0, 0, 0];
  const y = 0.2126 * g.rgb[0] + 0.7152 * g.rgb[1] + 0.0722 * g.rgb[2];
  const k = (Number.isFinite(g.ratio) ? g.ratio / y : 1) / Math.PI;
  return [g.rgb[0] * k, g.rgb[1] * k, g.rgb[2] * k];
};
/** An entry face's emissivity (charred ablators and coated tiles sit near 0.85 to 0.9). */
export const FACE_EMISSIVITY = 0.85;
export const SHEATH_SHARE = 0.03;
/** The glowing air's mean light over its bright part, as a share of `sheath` (both its walls, torn and fading as surface-lander.ts draws it). */
export const SHEATH_SEEN = 0.5;
export const FLAME_K = 1800;
export const FLAME_SHARE = 0.25;
/** What an engine throws out: fuel that leaves glowing soot, or hydrogen, which burns on in air with next to none. */
export type Exhaust = "sooty" | "hydrogen";
/** Each flame's temperature, its light as a share of a solid thing's that hot, its own colour where it is not a hot
 * body's (linear, its luminance 1), and the lamp's colour temperature. Picture choices (fudge register, JD4-drop-ship). */
export const FLAMES: Record<Exhaust, { k: number; share: number; tint?: V3; lamp_k: number }> = {
  sooty: { k: FLAME_K, share: FLAME_SHARE, lamp_k: FLAME_K },
  hydrogen: { k: 2400, share: 0.002, tint: [0.72, 0.97, 2.1], lamp_k: 12000 },
};

/** The flame's own size in the base's radius, from the base down, and its mean light over that as a share of `flame`
 * (surface-lander.ts draws it: fading with length, its shell brighter edge on, both walls seen). */
export const FLAME_SIZE = { r: 0.5, length: 4.4, share: 0.28 } as const;
/**
 * The engine's flame as a lamp in the one light system: what the drawn flame gives out, as lumens. Its wall shines
 * evenly every way, so it sends out π times its radiance from each square metre. `lux_unit`: lux in one drawing unit.
 */
export function flameLumens(flame: V3, lux_unit: number, base_r_m: number): number {
  const y = 0.2126 * flame[0] + 0.7152 * flame[1] + 0.0722 * flame[2];
  const area = 2 * Math.PI * FLAME_SIZE.r * FLAME_SIZE.length * base_r_m * base_r_m;
  return Math.PI * y * FLAME_SIZE.share * lux_unit * area;
}

/** The laid-out radius a parachute fills to, metres: about 0.7 of the flat circle of its area (fudge register, FILM-craft). */
export const chuteRadius = (area_m2: number): number => 0.7 * Math.sqrt(Math.max(0, area_m2) / Math.PI);
