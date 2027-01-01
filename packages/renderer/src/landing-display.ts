// The landing display (RG1): what a craft's own two-colour screen shows on the way down. Diamonds stand on the real path
// ahead, square to it, closing on the landing site; the site is picked out in red; the craft's figures are read against its
// own limits. Green is the flight, red is the site and what is wrong, and red never stands alone: it comes with a shape, a
// word or a flash. Everything here is worked out from the kernel's descent (telemetry, the craft, the outcome). Pure:
// positions in the site's frame in metres, seconds of the flight; nothing here draws.
import type { DescentPlan, DescentSample, RideSample } from "../../ui-contract/src/index.ts";
import { GREEN_TUBE, landingReadings } from "../../ui-contract/src/index.ts";
import { bellyShare } from "./surface-lander.ts";
import { craftLight, rideAt, telemetryAt, upAt, type FilmView, type FlownPoint } from "./landing-film.ts";
import type { Patch } from "./surface-patch.ts";

type V3 = [number, number, number];
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const add = (a: readonly number[], b: readonly number[], k = 1): V3 => [a[0]! + b[0]! * k, a[1]! + b[1]! * k, a[2]! + b[2]! * k];
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: readonly number[]) => Math.hypot(a[0]!, a[1]!, a[2]!);
const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The red of a two-colour tube: bright enough to read on near black, and lighter than a pure red for eyes that see little red. */
export const SCREEN_RED: string = GREEN_TUBE.second;

// ── Where the screen looks ──────────────────────────────────────────────────────────────────────────────────────────

const RAD = Math.PI / 180;
/** The site is kept no lower than this under the middle of the screen, degrees: far out, and coming straight down on it. */
const SITE_LOW_DEG = { far: 17, over: 5 };
/** Never quite straight down, where "up" on the screen would have no direction. */
const STEEPEST_DEG = 86;

/**
 * The screen's camera: the window's own view (the horizon in its upper part) until the site would sink out of it, then
 * tipped down just far enough to hold the site in the picture, and so onto it for the straight drop at the end.
 */
export function displayView(window: FilmView, site: V3, radius_m: number): FilmView {
  const up = upAt(window.eye, radius_m);
  const to = sub(site, window.eye);
  const d = len(to);
  if (!(d > 0)) return window;
  const below = Math.asin(Math.min(1, Math.max(-1, -dot(to, up) / d))) / RAD;
  const now = Math.asin(Math.min(1, Math.max(-1, -dot(window.forward, up)))) / RAD;
  const over = Math.min(1, Math.max(0, (below - 30) / 50));
  const low = SITE_LOW_DEG.far + (SITE_LOW_DEG.over - SITE_LOW_DEG.far) * over;
  const down = Math.min(STEEPEST_DEG, below - low);
  if (down <= now) return window;
  const ahead = norm(add(window.forward, up, -dot(window.forward, up)));
  return { ...window, up, forward: norm(add([ahead[0] * Math.cos(down * RAD), ahead[1] * Math.cos(down * RAD), ahead[2] * Math.cos(down * RAD)], up, -Math.sin(down * RAD))) };
}

// ── The way down as diamonds ────────────────────────────────────────────────────────────────────────────────────────

/** How far along its path each point of the track is from the touchdown, metres. */
export function pathLeft(track: readonly FlownPoint[]): number[] {
  const out = new Array<number>(track.length).fill(0);
  for (let i = track.length - 2; i >= 0; i--) out[i] = out[i + 1]! + Math.hypot(track[i + 1]!.x - track[i]!.x, track[i + 1]!.y - track[i]!.y, track[i + 1]!.z - track[i]!.z);
  return out;
}
/** How much of the path is left at a second of the flight, and the second at which so much is left. */
export function leftAt(track: readonly FlownPoint[], left: readonly number[], t_s: number): number {
  const i = track.findIndex((p) => p.t_s >= t_s);
  if (i <= 0) return left[i < 0 ? left.length - 1 : 0] ?? 0;
  const [a, b] = [track[i - 1]!.t_s, track[i]!.t_s];
  return left[i - 1]! + (left[i]! - left[i - 1]!) * (b > a ? (t_s - a) / (b - a) : 1);
}
export function whenLeft(track: readonly FlownPoint[], left: readonly number[], m: number): number {
  const i = left.findIndex((l) => l <= m);
  if (i <= 0) return track[i < 0 ? track.length - 1 : 0]!.t_s;
  const [a, b] = [left[i - 1]!, left[i]!];
  return track[i - 1]!.t_s + (track[i]!.t_s - track[i - 1]!.t_s) * (a > b ? (a - m) / (a - b) : 1);
}

/** Diamonds stand at even steps of the way left, this many for each ten times nearer: the same spacing to the eye from orbit to the ground. */
export const DIAMONDS_A_DECADE = 7;
/** Half a diamond's width as a share of the way left there: a passage that narrows onto the site. */
export const DIAMOND_SPREAD = 0.075;
/** No diamond stands nearer the site than this many half widths of the craft's own room. */
const LAST_AT = 2.5;
export interface Diamond {
  /** Its four corners: right, top, left, bottom. */
  corners: [V3, V3, V3, V3];
  at: V3;
  t_s: number;
  /** How near it is, 1 at the craft to 0 at the site. */
  near: number;
}
/**
 * The diamonds ahead, nearest first. `place` gives where the craft is at a second of the flight; `eye` is where the screen
 * looks from, which is not the craft's base: the way ahead is drawn from the eye and comes down on the real path's end.
 */
export function diamondsAhead(track: readonly FlownPoint[], left: readonly number[], t_s: number, place: (t: number) => V3, eye: V3, radius_m: number, least_m: number, most = 7): Diamond[] {
  if (track.length < 2) return [];
  const now = leftAt(track, left, t_s);
  if (!(now > 0)) return [];
  const aside = sub(eye, place(t_s));
  const at = (t: number, m: number): V3 => add(place(t), aside, Math.min(1, m / now));
  const out: Diamond[] = [];
  const first = Math.floor(Math.log10(now) * DIAMONDS_A_DECADE - 1e-9);
  for (let n = first; out.length < most; n--) {
    const m = Math.pow(10, n / DIAMONDS_A_DECADE);
    // The last ones are as wide as the craft is; nearer in than this they would only pile up on the site.
    if (m < LAST_AT * least_m) break;
    const t = whenLeft(track, left, m);
    const p = at(t, m);
    const before = at(whenLeft(track, left, m * 1.05), m * 1.05);
    const along = norm(sub(p, before));
    const up = upAt(p, radius_m);
    // Straight down there is no "up" across the path: the way it came over the ground stands in for it.
    const steep = Math.abs(dot(along, up)) > 0.999;
    const right = norm(cross(along, steep ? [1, 0, 0] : up));
    const top = cross(right, along);
    const half = Math.max(least_m, DIAMOND_SPREAD * m);
    out.push({ at: p, t_s: t, near: m / now, corners: [add(p, right, half), add(p, top, half), add(p, right, -half), add(p, top, -half)] });
  }
  return out;
}

/** A level ring on the ground round the site. */
export function siteRing(at: V3, radius_m: number, n = 24): V3[] {
  return Array.from({ length: n }, (_, i) => [at[0] + radius_m * Math.cos((2 * Math.PI * i) / n), at[1] + radius_m * Math.sin((2 * Math.PI * i) / n), at[2]]);
}
/** Whether the world's own curve hides a point of its ground from an eye. */
export function pastHorizon(eye: V3, site: V3, radius_m: number): boolean {
  const c = (p: V3) => Math.hypot(p[0], p[1], p[2] + radius_m);
  const [e, s] = [c(eye), c(site)];
  const low = Math.min(radius_m, s);
  const between = Math.acos(Math.min(1, Math.max(-1, (eye[0] * site[0] + eye[1] * site[1] + (eye[2] + radius_m) * (site[2] + radius_m)) / (e * s))));
  return between > Math.acos(Math.min(1, low / e)) + Math.acos(Math.min(1, low / s));
}

// ── The craft's figures, and what is wrong ──────────────────────────────────────────────────────────────────────────

export interface LandingFigures {
  height_m: number;
  speed_m_s: number;
  /** Downward is above zero. */
  sink_m_s: number;
  range_m: number;
  to_go_s: number;
  /** Share of its engines' full push; null for a craft with none. */
  thrust: number | null;
  /** Share of its fuel left; null for a craft with none. */
  fuel: number | null;
  /** Shares of the craft's own limits, 1 at the limit. */
  heat: number;
  /** How hot its skin is where the air heats it, K: at the nose, half way back and at the stern (one figure for a craft that falls on its base). */
  skin_k: number[];
  g: number;
  felt_g: number;
  hull: number;
  /** How high it must still be to stop at full push, metres; null where that means nothing yet, Infinity where it cannot stop. */
  stop_m: number | null;
}
export type AlarmId = "heat" | "g" | "hull" | "stop" | "fuel" | "site";
export interface Alarm {
  id: AlarmId;
  /** `watch`: near a limit. `danger`: past it. */
  level: "watch" | "danger";
  /** What the screen says, and the one line why. */
  says: string;
  why: string;
}

interface Engine {
  thrust_n: number;
  propellant_kg: number;
}
/** What stays the same all the way down: worked out once for a flight. */
export interface LandingCraft {
  plan: DescentPlan;
  tel: readonly DescentSample[];
  fuel: readonly number[];
  engine: Engine | null;
  heat_limit: number;
  g_limit: number;
  touchdown_m_s: number;
  lit_s: number | null;
}
export function landingCraft(plan: DescentPlan, tel: readonly DescentSample[]): LandingCraft {
  const e = plan.lander["engine"] as Engine | null | undefined;
  const engine = e && e.thrust_n > 0 && e.propellant_kg > 0 ? e : null;
  const n = (k: string, d: number) => (Number(plan.lander[k]) > 0 ? Number(plan.lander[k]) : d);
  return { plan, tel, fuel: landingReadings(plan, tel).map((x) => x.r["craft.propellant_left"]), engine, heat_limit: n("heat_limit_w_cm2", Infinity), g_limit: n("g_limit", Infinity), touchdown_m_s: n("touchdown_m_s", 10), lit_s: plan.descent.events.find((x) => x.kind === "burn")?.t_s ?? null };
}

export function landingFigures(c: LandingCraft, ride: readonly RideSample[] | undefined, t_s: number): LandingFigures {
  const s = telemetryAt(c.tel, t_s);
  const end = c.tel[c.tel.length - 1]!;
  const i = c.tel.findIndex((x) => x.t_s >= t_s);
  const fuel = i <= 0 ? c.fuel[i < 0 ? c.fuel.length - 1 : 0]! : c.fuel[i - 1]! + (c.fuel[i]! - c.fuel[i - 1]!) * ((t_s - c.tel[i - 1]!.t_s) / Math.max(1e-6, c.tel[i]!.t_s - c.tel[i - 1]!.t_s));
  const felt = rideAt(ride, c.plan.descent.telemetry, t_s);
  const sink = -s.vertical_m_s;
  // What its engines can stop it in from here: v² / 2a, on the spare push over its weight, as the kernel's own guidance reckons it.
  let stop: number | null = null;
  const lit = c.lit_s !== null && t_s >= c.lit_s;
  if (sink > c.touchdown_m_s && (lit || s.altitude_m < sink * STOP_LOOK_S)) {
    const used = c.engine ? (1 - fuel) * c.engine.propellant_kg : 0;
    const spare = c.engine && fuel > 0.001 ? c.engine.thrust_n / Math.max(1, c.plan.lander.mass_kg - used) - c.plan.gravity_m_s2 : -1;
    stop = spare > 0 ? (sink * sink - c.touchdown_m_s * c.touchdown_m_s) / (2 * spare) : Infinity;
  }
  return {
    height_m: Math.max(0, s.altitude_m),
    speed_m_s: s.speed_m_s,
    sink_m_s: sink,
    range_m: Math.max(0, end.downrange_km - s.downrange_km) * 1000,
    to_go_s: Math.max(0, end.t_s - t_s),
    thrust: c.engine ? s.thrust : null,
    fuel: c.engine ? fuel : null,
    heat: s.heat_w_cm2 / c.heat_limit,
    skin_k: (c.plan.lander["belly_down"] === true ? [0, 0.5, 1] : [0]).map((back) => skinAt(s.heat_w_cm2) * bellyShare(back)),
    g: s.decel_g / c.g_limit,
    felt_g: s.decel_g,
    hull: felt.load,
    stop_m: stop,
  };
}
/** What a skin settles at under a heating, W/cm², glowing it all away. */
export const skinAt = (heat_w_cm2: number): number => craftLight(heat_w_cm2, 0, null).face_k;
/** Its skin is worth a place on the screen from here, K: hotter than any day's sun could make it. */
export const SKIN_HOT_K = 600;
/** Before its engines light, whether it can still stop is asked only when the ground is this many seconds of falling away. */
const STOP_LOOK_S = 8;
/** A burn at full push all the way down needs just the height it has: only clearly more than that is a danger. */
const STOP_SLACK = 1.02;
/** Near a limit: the kernel's own share for a caution (sse-nav descent.rs `level`). */
export const NEAR_LIMIT = 0.75;
/** Fuel under this share is worth a word. */
const FUEL_LOW = 0.1;

/**
 * What is wrong now, worst first. Each comes from the flight's own figures at this moment, never from how the flight is
 * known to end: a screen aboard knows no more than its instruments.
 */
export function landingAlarms(c: LandingCraft, f: LandingFigures): Alarm[] {
  const out: Alarm[] = [];
  const share = (id: AlarmId, v: number, near: string, past: string, what: string) => {
    if (v > 1) out.push({ id, level: "danger", says: past, why: `${what} at ${Math.round(v * 100)}% of its limit` });
    else if (v > NEAR_LIMIT) out.push({ id, level: "watch", says: near, why: `${what} at ${Math.round(v * 100)}% of its limit` });
  };
  if (f.stop_m !== null && f.stop_m > f.height_m * STOP_SLACK + 1) out.push({ id: "stop", level: "danger", says: "TOO FAST TO STOP", why: Number.isFinite(f.stop_m) ? `Needs ${Math.round(f.stop_m)} m to stop, has ${Math.round(f.height_m)} m` : "Nothing left to slow it with" });
  if (f.fuel !== null && f.height_m > 1) {
    if (f.fuel <= 0.001) out.push({ id: "fuel", level: "danger", says: "FUEL GONE", why: "Its engines have stopped" });
    else if (f.fuel < FUEL_LOW) out.push({ id: "fuel", level: "watch", says: "FUEL LOW", why: `${Math.round(f.fuel * 100)}% left` });
  }
  share("heat", f.heat, "HULL HOT", "HULL TOO HOT", "Heating");
  share("g", f.g, "HIGH G", "TOO MANY G", "Braking");
  share("hull", f.hull, "HULL STRAINED", "HULL OVERLOADED", "The hull's load");
  if (!c.plan.site.ok && !c.plan.deck && f.height_m < SITE_LOOK_M) out.push({ id: "site", level: "watch", says: "BAD GROUND", why: c.plan.site.why[0] ?? "The site is steep or rough" });
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "danger" ? -1 : 1));
}
/** From this height down the ground at the site is worth a warning of its own. */
const SITE_LOOK_M = 5000;

/** Whether the screen is in red alert: as the game master called it, or else because something is past its limit. */
export const redAlert = (called: boolean | undefined, alarms: readonly Alarm[]): boolean => called ?? alarms.some((a) => a.level === "danger");

/** On for the first part of each second and a bit, off for the rest: under one flash a second, far below what can harm. Steady where motion is reduced. */
export const flashOn = (seconds: number, still: boolean): boolean => still || (((seconds % FLASH_S) + FLASH_S) % FLASH_S) < FLASH_S * 0.62;
const FLASH_S = 1.2;

// ── Tapes ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The marks of a scale that runs by equal ratios (1, 2, 5, 10, ...) within `decades` either side of a value; `at` is -1 at its foot to 1 at its head. */
export function tapeMarks(value: number, decades: number, least: number): { v: number; at: number; big: boolean }[] {
  const mid = Math.log10(Math.max(least, value));
  const out: { v: number; at: number; big: boolean }[] = [];
  for (let e = Math.floor(mid - decades) - 1; e <= mid + decades; e++)
    for (const k of [1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const v = k * Math.pow(10, e);
      const at = (Math.log10(v) - mid) / decades;
      if (v >= least * 0.999 && Math.abs(at) <= 1) out.push({ v, at, big: k === 1 || k === 2 || k === 5 });
    }
  return out;
}
/** Where a value stands on such a tape, held at its ends; null past them where `held` is off. */
export function onTape(value: number, mark: number, decades: number, least: number): number {
  return Math.min(1.02, Math.max(-1.02, (Math.log10(Math.max(least, mark)) - Math.log10(Math.max(least, value))) / decades));
}

/**
 * The heights the ground's tone runs between round the site, m over the datum: nearly the lowest and highest land within
 * `within_m`, one peak or pit in fifty left out. Never less than 50 m apart, so a plain stays an even tone.
 */
export function reliefRange(p: Pick<Patch, "n" | "half_m" | "step_m" | "height_m">, within_m: number): [number, number] {
  const z: number[] = [];
  for (let j = 0; j < p.n; j++) for (let i = 0; i < p.n; i++) if (Math.hypot(i * p.step_m - p.half_m, j * p.step_m - p.half_m) <= within_m) z.push(p.height_m[j * p.n + i]!);
  if (!z.length) return [0, 0];
  z.sort((a, b) => a - b);
  const [low, high] = [z[Math.floor(z.length * 0.02)]!, z[Math.min(z.length - 1, Math.floor(z.length * 0.98))]!];
  return [low, Math.max(high, low + 50)];
}
/** How far round the site its hills are judged high or low by. */
export const RELIEF_WITHIN_M = 40e3;

/**
 * A figure that runs keeps its places: 38.0 between 38.1 and 37.9, or its text jumps sideways at every whole number.
 * Its thousands are counted with their commas in: "1,520 km" has all its figures already.
 */
export const keptPlaces = (text: string, sig: number): string =>
  text.replace(/^([-−]?)(\d[\d,]*)(?:\.(\d+))?/, (_, sign: string, whole: string, part = "") => {
    const places = Math.max(part.length, sig - whole.replaceAll(",", "").length);
    return sign + whole + (places > 0 ? `.${part.padEnd(places, "0")}` : "");
  });
