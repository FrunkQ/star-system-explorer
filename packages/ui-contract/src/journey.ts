// The journey (GZ1, design/SSE4-grand-zoom-design.md sections 5.2 to 5.6 and 5.10): one way in (approach.ts),
// played. `journeyPlan` lays out the rungs passed, the stops, the seams and the timings; `journeyAt` gives, for one
// journey time, each view's camera. The journey is a pure function of journey time: nothing here reads a clock, so a
// journey can be paused, stepped back, played at any frame rate and filmed frame by frame (the trailer rig asks for
// time t and gets exactly that frame). Presentation only: never read by physics, never in the state hash.
//
// How it moves (5.3): within a run between two rests (the start, each stop, the turn of a journey that rises first,
// and the end) the picture's width shrinks or grows at one rate in powers of ten, easing in and out at the rests.
// Seams are not rests: the zoom goes on through them while the two views cross-fade (5.4). Directions are each
// rung's own: a rung's aim says the line of sight it opens at (`arrive`), its good viewing angle (`good`, at its stop
// width) and the one it leaves at (`leave`, which should be the next rung's `arrive` seen in this rung's frame:
// `place_chain`, GZ2, supplies that). The last rung ends exactly on the bookmark's pose.
import { REDUCED_FADE_MS } from "./delivery.ts";
import type { Pose, Vec3 } from "./pose.ts";
import { constant } from "./sheet.ts";
import { RUNG_INFO, RUNG_WORDS, fullApproach, rungDrawn, rungRank, RUNGS, type Approach, type FullApproach, type LadderRung } from "./approach.ts";

export const JOURNEY_SCHEMA = "sse.journey/1";

/** The shortest cross-fade at a seam, seconds (design 5.4: about a third of a second, never stopping the zoom). */
export const SEAM_FADE_S = 1 / 3;
/** The cross-fade spans this many factors of ten either side of the seam's width, so it is as long in the picture at
 * every pace: the recovered mock-up Alex liked (27 Nov) blends over 0.22 a side, about 0.9 s at stately. A third of a
 * second read as a hard cut on the first real-GPU capture. Never shorter than `SEAM_FADE_S`. */
export const SEAM_FADE_DECADES = 0.22;
/** The short form, per change of rung (design 5.6: about 0.6 s). */
export const SHORT_RUNG_S = 0.6;
/** Seconds per factor of ten in width (5.3: stately is about two; question 8: brisk about 25 s and slow about 90 s
 * for the whole grand zoom against stately's 45). */
export const PACE_S_PER_DECADE = { brisk: 1.1, stately: 2, slow: 4 } as const;
/** At each rest the zoom eases in or out over this many factors of ten. */
export const RAMP_DECADES = 0.3;
/** Under reduced motion each rung passed is held about this long (5.10). */
export const REDUCED_HOLD_S = 2;
/** Under reduced motion a change of rung is the plain fade used everywhere else. */
export const REDUCED_FADE_S = REDUCED_FADE_MS / 1000;
/** Two stops on one chain must differ at least this much in width, or the journey has nothing to zoom through. */
export const MIN_STOP_RATIO = 2;

/** What one rung's view is aimed at, for one target. Directions are unit vectors from the target towards the eye in
 * the rung's own frame (z its pole), as `Pose.eye_dir`; every key may be left out. */
export interface RungAim {
  /** The target's address at this rung (the galaxy, the star, the world), for the view's port. */
  target?: string;
  /** The picture's width at this rung's stop, metres. Left out: `RUNG_INFO[rung].stop_m`. */
  width_m?: number;
  /**
   * The narrowest picture this rung's view draws truthfully (grand zoom blends, GZB1): closer in, its picture says
   * nothing more (a galaxy's face a few hundred parsecs a pixel), so the seam to the rung below comes no lower.
   */
  floor_m?: number;
  /** The widest picture this rung's view can draw (its camera's furthest): the seam from the rung above comes no higher. */
  widest_m?: number;
  arrive?: Vec3;
  good?: Vec3;
  leave?: Vec3;
  up?: Vec3;
  /**
   * Where the rung above has other axes (a system lies at a slant in its galaxy, GZ7): takes this rung's directions to
   * that one's. The turn between their good views is then one, spread evenly over the zoom between their stops.
   */
  slant?: Turn3;
}

export interface JourneyAsk {
  /** The rung of the place arrived at (`rungOfPlace`). */
  to: LadderRung;
  approach?: Approach | null;
  /** Where the viewer is now: needed when the way in is from "here". */
  here?: LadderRung;
  /** The lowest rung here and the place share (`sharedRung`). Left out: the higher of here and the place. */
  shared?: LadderRung;
  /** The highest rung the role travelling knows (5.8): the journey never starts above it. */
  ceiling?: LadderRung;
  /** Aims along the place's chain, by rung. */
  down?: Partial<Record<LadderRung, RungAim>>;
  /** Aims along here's chain, for a journey that rises first. */
  up?: Partial<Record<LadderRung, RungAim>>;
  /** The picture's width where a journey from "here" starts (the view in front now). Left out: here's stop. */
  start_m?: number;
  /** Where it ends: the bookmark's pose as a width and a direction (`journeyEnd`). Left out: the place's stop. */
  end?: { width_m: number; eye_dir?: Vec3; up?: Vec3 };
  reduced_motion?: boolean;
  /** The way along the web's strands to the galaxy (the kernel's `home.route`): places in comoving Mpc, evenly spaced,
   * the way in first and the galaxy last. A journey that starts on the web flies along it first (`travelAt`). */
  route?: readonly Vec3[] | null;
  /** Which rungs a view can draw. Left out: every rung that is not held (`rungDrawn`). */
  drawn?: (r: LadderRung) => boolean;
}

/** One rung passed, in the order passed. A journey that rises first passes "up" rungs, turns at the shared rung and
 * passes "down" rungs; one from a rung passes only "down" rungs (the first is where it starts). */
export interface JourneyEntry {
  rung: LadderRung;
  side: "up" | "turn" | "down";
  target?: string;
  /** The picture's width at this rung's good view. */
  stop_m: number;
  /** When this rung's view is first drawn and last drawn (seam windows included). The port must be ready by `t_in`:
   * read ahead of it, and hold the journey on the rung before if it is not (5.4). */
  t_in: number;
  t_out: number;
}

/** A stop: the zoom at rest, the HUD up (5.5). `hold_s` null: until Go on (`journeyHold`). */
export interface JourneyStop {
  index: number;
  entry: number;
  rung: LadderRung;
  t: number;
  width_m: number;
  hold_s: number | null;
}

/** A change of rung: both views drawn and the outgoing one fading over the incoming one during `fade`. */
export interface JourneySeam {
  from_entry: number;
  to_entry: number;
  t: number;
  width_m: number;
  fade: [number, number];
  /** Under reduced motion nothing zooms: each view keeps its own width through the fade. */
  out_m?: number;
  in_m?: number;
  /**
   * Widths no view draws truthfully (GZB1): the rung above stops at `hi_m`, the rung below starts at `lo_m`. The
   * journey crosses the gap in one cross-fade of `GAP_SEEN_DECADES`' time, each view held at its own edge, rather
   * than zooming a picture past what it can say (a galaxy's face blown to white, a system frozen at its widest).
   */
  gap?: { hi_m: number; lo_m: number };
}

/** A gap of `D` factors of ten, starting `from` factors of ten into a move, travelled in the time of `seen`. */
export interface JourneyGap {
  from: number;
  D: number;
  seen: number;
}
/** The flight along the web's strands before the zoom (Alex, 23 Dec 2026). */
export interface JourneyTravel {
  /** When it leaves the way in, and when it is over the galaxy: a little into the zoom, so it arrives as the zoom begins. */
  t0: number;
  t1: number;
  /** The way, smoothed, from the galaxy (the last place, 0), Mpc. */
  way: Vec3[];
  length_mpc: number;
  /** Which way the cinematic path comes round at the end: the shorter. */
  turn: 1 | -1;
}
export type JourneyLeg = { kind: "travel"; t0: number; t1: number; w0: number; w1: number } | { kind: "move"; t0: number; t1: number; w0: number; w1: number; k: number; gaps?: JourneyGap[] } | { kind: "rest"; t0: number; t1: number; w: number };
/** How many factors of ten of ordinary travel a gap between two rungs takes (GZB1): about a second at stately pace. */
export const GAP_SEEN_DECADES = 0.5;
/** A move's factors of ten as travelled in time (gaps shrunk to their `seen`), from real ones, and back. */
const effOf = (gaps: readonly JourneyGap[] | undefined, p: number): number => {
  let e = p;
  for (const g of gaps ?? []) if (p > g.from) e -= Math.min(p - g.from, g.D) * (1 - g.seen / g.D);
  return e;
};
const realOf = (gaps: readonly JourneyGap[] | undefined, e: number): number => {
  let shift = 0;
  for (const g of gaps ?? []) {
    const start = g.from - shift;
    if (e <= start) break;
    if (e <= start + g.seen) return g.from + ((e - start) * g.D) / g.seen;
    shift += g.D - g.seen;
  }
  return e + shift;
};

export interface JourneyNote {
  code: "knowledge" | "held" | "widths" | "landing";
  /** One line for the GM's preview or the package log. */
  words: string;
}

interface Key {
  t: number;
  w: number;
  dir: Vec3;
  up: Vec3;
}

export interface JourneyPlan {
  schema: typeof JOURNEY_SCHEMA;
  approach: FullApproach;
  /** The rung the journey starts at, after the role's ceiling and held rungs. */
  from: LadderRung;
  path: JourneyEntry[];
  legs: JourneyLeg[];
  stops: JourneyStop[];
  seams: JourneySeam[];
  total_s: number;
  reduced: boolean;
  /** The last leg is the kernel's flown descent (ends "landing" to a site): the player replaces it (GZ3). */
  landing: boolean;
  notes: JourneyNote[];
  /** The flight along the web's strands, where there is one. */
  travel?: JourneyTravel;
  /** Per entry, the camera's directions through time (journeyAt reads them). */
  keys: Key[][];
  /** The one turn between two rungs with axes of their own (`RungAim.slant`): entry `low` and the one above it, over the
   * times `t`, from the one's good view to the other's, both along the upper's axes. */
  slant?: { low: number; m: Turn3; t: [number, number]; from: { dir: Vec3; up: Vec3 }; to: { dir: Vec3; up: Vec3 } };
}

export type JourneyPlanned = { ok: true; plan: JourneyPlan } | { ok: false; why: string };

/** One view's camera at a moment: what a journey puts on that view's port (view-port.ts `ViewPort.set`). */
export interface JourneyCamera {
  entry: number;
  rung: LadderRung;
  target?: string;
  width_m: number;
  eye_dir: Vec3;
  up: Vec3;
  /** 1 except for the outgoing view in a seam, which is drawn over the incoming one. */
  opacity: number;
  /** Where the target sits off the picture's middle, right and up, as parts of the picture's width (a cinematic path
   * only). Left out: in the middle. */
  pan?: [number, number];
  /** On the flight along the web's strands: how far the place the camera looks at still is from the galaxy, Mpc. */
  off_mpc?: Vec3;
  /** On that flight, the side the strands' soft slice faces: it holds the way ahead, not just the place looked at. */
  slice?: Vec3;
}

/** The journey at one moment. */
export interface JourneyFrame {
  t: number;
  /** The entry in front: the place line's current step and the caption's subject. */
  entry: number;
  rung: LadderRung;
  width_m: number;
  /** Views to draw, bottom first: one, or two in a seam (the incoming one under the outgoing one). */
  views: JourneyCamera[];
  stop: JourneyStop | null;
  moving: boolean;
  /** Whether the HUD is up; null leaves it as the viewer has it. */
  hud: boolean | null;
  /** The words at a stop; "none" while moving. */
  words: "captions" | "names" | "none";
  /** The target ringed in the accent (at a stop, unless HUD and words are both off). */
  ring: boolean;
  /** The one line of width while moving (5.7): on unless the way in says HUD never (with the viewer's HUD, only when
   * that is on). */
  width_line: boolean;
  /** Where the destination is in the picture: right and up of its middle, as parts of its width. */
  at: [number, number];
  done: boolean;
}

// The journey port (5.3) is now the one view port (view-port.ts `ViewPort`, step E): a journey puts each view's camera
// with `set` every frame, waits on `settled("proper")` for its reads, and captures with `drawn()`.

// --- vectors ---------------------------------------------------------------------------------------------------
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Any unit vector square to v. */
const perp = (v: Vec3): Vec3 => norm(cross(v, Math.abs(v[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
/** Along the great circle from a to b. */
function slerp(a0: Vec3, b0: Vec3, u: number): Vec3 {
  const a = norm(a0);
  const b = norm(b0);
  const c = Math.max(-1, Math.min(1, dot(a, b)));
  if (c > 0.9999995) return norm([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]);
  const axis = c < -0.9999995 ? perp(a) : null;
  const th = Math.acos(c);
  if (axis) {
    // Opposite directions: turn about any square axis.
    const o = norm(cross(axis, a));
    const ang = Math.PI * u;
    return norm([a[0] * Math.cos(ang) + o[0] * Math.sin(ang), a[1] * Math.cos(ang) + o[1] * Math.sin(ang), a[2] * Math.cos(ang) + o[2] * Math.sin(ang)]);
  }
  const s = Math.sin(th);
  const wa = Math.sin((1 - u) * th) / s;
  const wb = Math.sin(u * th) / s;
  return norm([a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb]);
}
/** Up made square to the line of sight. */
function squareUp(up: Vec3, dir: Vec3): Vec3 {
  const d = dot(up, dir);
  const u: Vec3 = [up[0] - d * dir[0], up[1] - d * dir[1], up[2] - d * dir[2]];
  return Math.hypot(u[0], u[1], u[2]) < 1e-6 ? perp(dir) : norm(u);
}

/** A rung's good viewing angle when nothing better is given: tilted, as the shared view controls' "Tilted". */
const TILT = 0.55;
export const DEFAULT_GOOD: Vec3 = [Math.cos(TILT), 0, Math.sin(TILT)];
export const DEFAULT_UP: Vec3 = [-Math.sin(TILT), 0, Math.cos(TILT)];

/** The picture's width a pose shows at its target, metres: what `JourneyAsk.end` takes from a bookmark's pose. */
export function poseWidthM(p: Pose): number {
  return 2 * p.eye_m * Math.tan(((p.fov_deg * Math.PI) / 180) / 2);
}
/** A bookmark's pose as the journey's end. */
export function journeyEnd(p: Pose): NonNullable<JourneyAsk["end"]> {
  return { width_m: poseWidthM(p), eye_dir: p.eye_dir, up: p.up };
}

/** A rotation as three rows. */
export type Turn3 = readonly [Vec3, Vec3, Vec3];
/** Between two axes frames, `m` taking the lower rung's directions to the upper's: a direction taken up, and one brought down. */
export const takenUp = (m: Turn3, v: Vec3): Vec3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
export const broughtDown = (m: Turn3, v: Vec3): Vec3 => [m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2], m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];

// --- the zoom profile ------------------------------------------------------------------------------------------
// A run of D factors of ten between two rests, at 1 s a factor of ten: ramps of 2R s at each end (R factors of ten
// each), steady between; a short run is two ramps meeting. Every pace is this profile stretched by k s a decade.
const R = RAMP_DECADES;
const unitTime = (D: number) => (D >= 2 * R ? D + 2 * R : 2 * Math.sqrt(2 * R * D));
/** Factors of ten travelled after τ unit seconds of a run of D. */
function travelled(D: number, tau: number): number {
  const f = unitTime(D);
  const a = 1 / (2 * R);
  if (tau <= 0) return 0;
  if (tau >= f) return D;
  if (D >= 2 * R) {
    const e = 2 * R;
    if (tau < e) return (a * tau * tau) / 2;
    if (tau <= f - e) return R + (tau - e);
    return D - (a * (f - tau) ** 2) / 2;
  }
  const h = f / 2;
  return tau < h ? (a * tau * tau) / 2 : D - (a * (f - tau) ** 2) / 2;
}
/** The unit time at which a run of D has travelled p (the inverse of `travelled`). */
function timeOf(D: number, p: number): number {
  const f = unitTime(D);
  const a = 1 / (2 * R);
  if (p <= 0) return 0;
  if (p >= D) return f;
  if (D >= 2 * R) {
    const e = 2 * R;
    if (p < R) return Math.sqrt((2 * p) / a);
    if (p <= D - R) return e + (p - R);
    return f - Math.sqrt((2 * (D - p)) / a);
  }
  return p < D / 2 ? Math.sqrt((2 * p) / a) : f - Math.sqrt((2 * (D - p)) / a);
}
const lg = Math.log10;

// --- the plan --------------------------------------------------------------------------------------------------
interface Way {
  w: number;
  rest: boolean;
  /** A stop at this rest, on this entry. */
  stop?: number;
  /** A seam from entry `seam` to the next. */
  seam?: number;
  entry: number;
  /** A seam across widths no view draws (GZB1). */
  gap?: { hi_m: number; lo_m: number };
}

/** Lay out a journey. Fails only when there is nothing to travel to: a held rung, or no "here" for "from here". */
export function journeyPlan(ask: JourneyAsk): JourneyPlanned {
  const a = fullApproach(ask.approach, ask.to);
  const drawn = ask.drawn ?? rungDrawn;
  const notes: JourneyNote[] = [];
  const to = ask.to;
  // Another card's place is a place like any other once it is open: the player opens it, then plans from "here".
  if (typeof a.from === "object") return { ok: false, why: "a journey from another card starts once that card's place is open (plan it from here)" };
  if (!drawn(to)) return { ok: false, why: RUNG_INFO[to].held ?? `${RUNG_WORDS[to]} is not drawn here` };

  // 1. The rungs passed.
  type E = { rung: LadderRung; side: JourneyEntry["side"]; aim: RungAim };
  const entries: E[] = [];
  const between = (lo: number, hi: number) => RUNGS.filter((r) => rungRank(r) > lo && rungRank(r) < hi);
  const heldBetween = (lo: number, hi: number) => between(lo, hi).filter((r) => !drawn(r));
  let from: LadderRung;
  if (a.from === "here") {
    const here = ask.here;
    if (!here) return { ok: false, why: "a journey from here needs to know where here is" };
    if (!drawn(here)) return { ok: false, why: RUNG_INFO[here].held ?? `${RUNG_WORDS[here]} is not drawn here` };
    let shared = ask.shared ?? (rungRank(here) < rungRank(to) ? here : to);
    if (rungRank(shared) > rungRank(here) || rungRank(shared) > rungRank(to)) return { ok: false, why: "the rung both places share must be above both" };
    if (!drawn(shared)) shared = RUNGS.slice(0, rungRank(shared)).filter(drawn).at(-1) ?? "web";
    from = here;
    const upAim = (r: LadderRung) => ask.up?.[r] ?? (r === shared ? (ask.down?.[r] ?? {}) : {});
    // Rising: here, then each drawn rung above it, to just below the shared rung; then the turn; then down.
    if (here !== shared) for (const r of [here, ...between(rungRank(shared), rungRank(here)).filter(drawn).reverse()]) entries.push({ rung: r, side: "up", aim: upAim(r) });
    entries.push({ rung: shared, side: entries.length ? "turn" : "down", aim: ask.down?.[shared] ?? ask.up?.[shared] ?? {} });
    for (const r of between(rungRank(shared), rungRank(to)).filter(drawn)) entries.push({ rung: r, side: "down", aim: ask.down?.[r] ?? {} });
    if (to !== shared) entries.push({ rung: to, side: "down", aim: ask.down?.[to] ?? {} });
    const held = [...heldBetween(rungRank(shared), rungRank(here)), ...heldBetween(rungRank(shared), rungRank(to))];
    for (const r of [...new Set(held)]) notes.push({ code: "held", words: `${RUNG_WORDS[r]} is passed over: ${RUNG_INFO[r].held ?? "no view draws it here"}.` });
  } else {
    from = a.from;
    if (rungRank(from) >= rungRank(to)) return { ok: false, why: `a way in from ${RUNG_WORDS[from]} starts at or below ${RUNG_WORDS[to]}` };
    const capped = !!ask.ceiling && rungRank(from) < rungRank(ask.ceiling);
    if (capped) from = ask.ceiling!;
    if (!drawn(from)) {
      // A held rung to start at: start at the drawn rung above it, or below it when the role knows no higher.
      const up = capped ? undefined : RUNGS.slice(0, rungRank(from)).filter(drawn).at(-1);
      const down = RUNGS.slice(rungRank(from) + 1, rungRank(to)).filter(drawn)[0];
      const next = up ?? down ?? to;
      if (!capped) notes.push({ code: "held", words: `Starts at ${RUNG_WORDS[next]}: ${RUNG_INFO[from].held ?? `${RUNG_WORDS[from]} is not drawn here`}.` });
      from = next;
    }
    if (rungRank(from) > rungRank(to)) from = to;
    if (capped) notes.push({ code: "knowledge", words: `Starts at ${RUNG_WORDS[from]}: they do not know where this place lies above it.` });
    for (const r of [from, ...between(rungRank(from), rungRank(to)).filter(drawn), ...(from === to ? [] : [to])]) entries.push({ rung: r, side: "down", aim: ask.down?.[r] ?? {} });
    for (const r of heldBetween(rungRank(from), rungRank(to))) notes.push({ code: "held", words: `${RUNG_WORDS[r]} is passed over: ${RUNG_INFO[r].held}.` });
  }
  if (a.along) notes.push({ code: "held", words: "Riding the card's route comes with the flight chart's postcards; this journey ends on the card." });
  if (a.ends === "landing" && to !== "site") notes.push({ code: "landing", words: "Ends with the camera: only a site has a flown descent." });

  // 2. Widths: each stop narrower than the one above it on its chain, the turn widest.
  const stopW = entries.map((e) => (e.aim.width_m && e.aim.width_m > 0 ? e.aim.width_m : RUNG_INFO[e.rung].stop_m));
  const turnAt = entries.findIndex((e) => e.side === "turn");
  const fix = (i: number, above: number) => {
    if (stopW[i]! * MIN_STOP_RATIO > above) {
      stopW[i] = above / MIN_STOP_RATIO;
      notes.push({ code: "widths", words: `${RUNG_WORDS[entries[i]!.rung]}'s width was more than its parent's; it was narrowed.` });
    }
  };
  const top = turnAt >= 0 ? turnAt : 0;
  for (let i = top + 1; i < entries.length; i++) fix(i, stopW[i - 1]!);
  for (let i = top - 1; i >= 0; i--) fix(i, stopW[i + 1]!);
  const seamW = entries.slice(1).map((_, i) => Math.sqrt(stopW[i]! * stopW[i + 1]!));
  const n = entries.length;
  // Where a view says what it can draw (GZB1): the seam moves inside both views' honest widths, and where the one above
  // stops before the one below can start, the widths between are a gap crossed in one cross-fade. On the way down only.
  const gapAt: ({ hi_m: number; lo_m: number } | undefined)[] = [];
  for (let i = 0; i < n - 1; i++) {
    if (entries[i]!.side === "up" || entries[i + 1]!.side === "up") continue;
    const room = [stopW[i + 1]! * MIN_STOP_RATIO, stopW[i]! / MIN_STOP_RATIO] as const;
    const fit = (w: number) => Math.max(room[0], Math.min(room[1], w));
    const hi = entries[i]!.aim.floor_m ? fit(entries[i]!.aim.floor_m!) : undefined;
    const lo = entries[i + 1]!.aim.widest_m ? fit(entries[i + 1]!.aim.widest_m!) : undefined;
    if (hi !== undefined && lo !== undefined && hi > lo * 1.01) {
      gapAt[i] = { hi_m: hi, lo_m: lo };
      seamW[i] = Math.sqrt(hi * lo);
    } else {
      if (hi !== undefined) seamW[i] = Math.max(seamW[i]!, hi);
      if (lo !== undefined) seamW[i] = Math.min(seamW[i]!, lo);
    }
  }
  let startW = a.from === "here" && ask.start_m && ask.start_m > 0 ? ask.start_m : stopW[0]!;
  let endW = ask.end?.width_m && ask.end.width_m > 0 ? ask.end.width_m : stopW[n - 1]!;
  if (n > 1) {
    // The start must lie inside the first rung's band and the end inside the last's, or a seam is crossed twice.
    const firstBand = entries[0]!.side === "up" ? seamW[0]! : Infinity;
    if (entries[0]!.side === "up" && startW * MIN_STOP_RATIO > firstBand) startW = firstBand / MIN_STOP_RATIO;
    if (entries[0]!.side !== "up" && startW < seamW[0]! * MIN_STOP_RATIO) startW = Math.max(startW, seamW[0]! * MIN_STOP_RATIO);
    if (endW * MIN_STOP_RATIO > seamW[n - 2]!) {
      endW = seamW[n - 2]! / MIN_STOP_RATIO;
      notes.push({ code: "widths", words: "The end was wider than its rung; it was narrowed to fit." });
    }
  }

  // 3. The ways: rests (start, stops, the turn, the end) and seams, in the order passed.
  const stopsOn = (i: number) => {
    const e = entries[i]!;
    if (e.side === "up") return false;
    if (a.from === "here" && i === 0) return false;
    if (i === n - 1) return false;
    return a.stops === "each" || (Array.isArray(a.stops) && a.stops.includes(e.rung));
  };
  const reduced = !!ask.reduced_motion;
  const short = a.pace === "short";
  const ways: Way[] = [];
  if (reduced) {
    // Nothing zooms: each rung held (two seconds, or as a stop says), then the plain fade. The short form is one fade.
    const shown = short ? (n > 1 ? [0, n - 1] : [0]) : entries.map((_, i) => i);
    shown.forEach((i, j) => {
      const w = i === 0 ? startW : i === n - 1 ? endW : stopW[i]!;
      ways.push({ w, rest: true, entry: i, ...(stopsOn(i) ? { stop: i } : {}) });
      if (j < shown.length - 1) ways.push({ w, rest: false, seam: i, entry: shown[j + 1]! });
    });
  } else {
    ways.push({ w: startW, rest: true, entry: 0, ...(stopsOn(0) ? { stop: 0 } : {}) });
    if (n === 1 && Math.abs(lg(endW / startW)) > 1e-9) ways.push({ w: endW, rest: true, entry: 0 });
    for (let i = 1; i < n; i++) {
      ways.push({ w: seamW[i - 1]!, rest: false, seam: i - 1, entry: i, ...(gapAt[i - 1] ? { gap: gapAt[i - 1]! } : {}) });
      if (i === n - 1) ways.push({ w: endW, rest: true, entry: i });
      else if (entries[i]!.side === "turn" || stopsOn(i)) ways.push({ w: stopW[i]!, rest: true, entry: i, ...(stopsOn(i) ? { stop: i } : {}) });
    }
  }

  // 4. Timings.
  const legs: JourneyLeg[] = [];
  const stops: JourneyStop[] = [];
  const seams: JourneySeam[] = [];
  const travel = from === "web" && a.from !== "here" && entries.length > 1 && !reduced && !short ? travelOf(ask.route, entries[0]!.aim.good ?? DEFAULT_GOOD) : null;
  /** The flight's length at stately pace, s, and how wide it is flown. */
  const travelS = travel ? travelSeconds(travel.length_mpc) : 0;
  const flyW = Math.min(startW, Math.max(TRAVEL_WIDTH_M, (seamW[0] ?? 0) * 10 ** (SEAM_FADE_DECADES + 0.1)));
  let travel_k = 0;
  const holdOf = (stop: boolean) => (stop ? (a.go_on === "press" ? null : a.go_on.after_s) : 0);
  let t = 0;
  if (reduced) {
    let prevW = ways[0]!.w;
    let prevEntry = 0;
    for (let i = 0; i < ways.length; i++) {
      const wy = ways[i]!;
      if (wy.rest) {
        const isStop = wy.stop !== undefined;
        const last = i === ways.length - 1;
        const hold = isStop ? holdOf(true) : last ? 0 : short ? 0 : REDUCED_HOLD_S;
        if (isStop) stops.push({ index: stops.length, entry: wy.entry, rung: entries[wy.entry]!.rung, t, width_m: wy.w, hold_s: hold });
        legs.push({ kind: "rest", t0: t, t1: t + (hold ?? 0), w: wy.w });
        t += hold ?? 0;
        prevW = wy.w;
        prevEntry = wy.entry;
      } else {
        const next = ways[i + 1]!;
        const ts = t + REDUCED_FADE_S / 2;
        seams.push({ from_entry: prevEntry, to_entry: wy.entry, t: ts, width_m: next.w, fade: [t, t + REDUCED_FADE_S], out_m: prevW, in_m: next.w });
        legs.push({ kind: "rest", t0: t, t1: ts, w: prevW });
        legs.push({ kind: "rest", t0: ts, t1: t + REDUCED_FADE_S, w: next.w });
        t += REDUCED_FADE_S;
      }
    }
  } else {
    const rests = ways.map((w, i) => (w.rest ? i : -1)).filter((i) => i >= 0);
    const runs = rests.slice(1).map((r, j) => {
      const from = rests[j]!;
      const w0 = j === 0 && travel ? flyW : ways[from]!.w;
      const D = Math.abs(lg(ways[r]!.w / w0));
      // The gaps this run crosses, in factors of ten from its start.
      const gaps: JourneyGap[] = [];
      for (let wi = from + 1; wi < r; wi++) {
        const g = ways[wi]!.gap;
        if (!g) continue;
        const a0 = Math.abs(lg(g.hi_m / w0));
        const gD = Math.abs(lg(g.lo_m / g.hi_m));
        if (gD > GAP_SEEN_DECADES) gaps.push({ from: Math.min(a0, D), D: gD, seen: GAP_SEEN_DECADES });
      }
      return { from, to: r, D, gaps, De: effOf(gaps, D) };
    });
    const unit = runs.reduce((s, r) => s + unitTime(r.De), 0) + (travel ? travelS / 2 : 0);
    const kOf = () => {
      if (typeof a.pace === "object") return unit > 0 ? a.pace.total_s / unit : 0;
      if (a.pace === "short") return unit > 0 ? (SHORT_RUNG_S * Math.max(1, n - 1)) / unit : 0;
      return PACE_S_PER_DECADE[a.pace];
    };
    const k = kOf();
    const restAt = (wi: number) => {
      const wy = ways[wi]!;
      const isStop = wy.stop !== undefined;
      const hold = holdOf(isStop);
      if (isStop) stops.push({ index: stops.length, entry: wy.entry, rung: entries[wy.entry]!.rung, t, width_m: wy.w, hold_s: hold });
      if ((hold ?? 0) > 0) legs.push({ kind: "rest", t0: t, t1: t + hold!, w: wy.w });
      t += hold ?? 0;
    };
    restAt(0);
    if (travel) {
      travel_k = k;
      const dur = (travelS / 2) * k;
      ((travel.t0 = t), (travel.t1 = t + dur));
      legs.push({ kind: "travel", t0: t, t1: t + dur, w0: startW, w1: flyW });
      t += dur;
    }
    for (const run of runs) {
      const w0 = run.from === 0 && travel ? flyW : ways[run.from]!.w;
      const w1 = ways[run.to]!.w;
      const dur = unitTime(run.De) * k;
      const at = (p: number) => t + timeOf(run.De, effOf(run.gaps, Math.max(0, Math.min(run.D, p)))) * k;
      for (let wi = run.from + 1; wi < run.to; wi++) {
        const wy = ways[wi]!;
        const p = Math.abs(lg(wy.w / w0));
        const ts = at(p);
        // A gap's fade spans the gap itself, from the view above's floor to the view below's widest.
        const pHi = wy.gap ? Math.abs(lg(wy.gap.hi_m / w0)) : p;
        const pLo = wy.gap ? Math.abs(lg(wy.gap.lo_m / w0)) : p;
        const lo = Math.min(ts - SEAM_FADE_S / 2, at(pHi - SEAM_FADE_DECADES));
        const hi = Math.max(ts + SEAM_FADE_S / 2, at(pLo + SEAM_FADE_DECADES));
        seams.push({ from_entry: wy.seam!, to_entry: wy.entry, t: ts, width_m: wy.w, fade: [lo, hi], ...(wy.gap ? { gap: wy.gap } : {}) });
      }
      if (dur > 0) legs.push({ kind: "move", t0: t, t1: t + dur, w0, w1, k, ...(run.gaps.length ? { gaps: run.gaps } : {}) });
      t += dur;
      restAt(run.to);
    }
  }
  const total = t;
  if (travel) {
    // On into the zoom by its own easing-in, so the one never stops before the other starts; over before the first seam.
    travel.t1 = Math.min(travel.t1 + 2 * R * travel_k, seams[0]?.fade[0] ?? total);
  }
  // Seam windows stay inside the journey, so the first and last frames show one view.
  for (const s of seams) {
    const len = s.fade[1] - s.fade[0];
    const lo = Math.max(0, Math.min(s.fade[0], total - len));
    s.fade = [lo, Math.min(total, lo + len)];
  }
  if (!legs.length) legs.push({ kind: "rest", t0: 0, t1: 0, w: endW });

  // 5. The entries' times and directions.
  const path: JourneyEntry[] = entries.map((e, i) => {
    const sIn = seams.find((s) => s.to_entry === i);
    const sOut = seams.find((s) => s.from_entry === i);
    return { rung: e.rung, side: e.side, ...(e.aim.target ? { target: e.aim.target } : {}), stop_m: stopW[i]!, t_in: sIn ? sIn.fade[0] : 0, t_out: sOut ? sOut.fade[1] : total };
  });
  const plan: JourneyPlan = { schema: JOURNEY_SCHEMA, approach: a, from, path, legs, stops, seams, total_s: total, reduced, landing: a.ends === "landing" && to === "site", notes, ...(travel ? { travel } : {}), keys: [] };
  plan.keys = entries.map((e, i) => {
    const good = e.aim.good ?? DEFAULT_GOOD;
    const up = e.aim.up ?? DEFAULT_UP;
    const keys: Key[] = [];
    const sIn = seams.find((s) => s.to_entry === i);
    const sOut = seams.find((s) => s.from_entry === i);
    const atT = (tt: number, dir: Vec3, u: Vec3) => keys.push({ t: tt, w: widthAt(plan, tt), dir: norm(dir), up: u });
    if (i === 0 || !sIn) atT(0, good, up);
    else atT(sIn.t, e.aim.arrive ?? good, up);
    if (!reduced) {
      const tg = crossing(plan, stopW[i]!, sIn ? sIn.t : 0, sOut ? sOut.t : total);
      if (tg !== null && tg > keys[0]!.t) atT(tg, good, up);
    }
    if (i === n - 1) atT(total, ask.end?.eye_dir ?? good, ask.end?.up ?? up);
    else if (sOut) atT(sOut.t, e.aim.leave ?? good, up);
    return keys.sort((x, y) => x.t - y.t);
  });
  const low = entries.findIndex((e, i) => i > 0 && e.side === "down" && !!e.aim.slant);
  if (low > 0 && !reduced) {
    // From the good view of the one to the good view of the other: where each is reached, else its first or last moment.
    const m = entries[low]!.aim.slant!;
    const seam = seams.find((s) => s.to_entry === low)!;
    const start = plan.keys[low - 1]!.filter((k) => k.t < seam.t).at(-1)!;
    const end = plan.keys[low]!.find((k) => k.t > seam.t);
    if (end) plan.slant = { low, m, t: [start.t, end.t], from: frameOf(start.dir, start.up), to: frameOf(takenUp(m, end.dir), takenUp(m, end.up)) };
  }
  return { ok: true, plan };
}

/** The first time in [t0, t1] the picture's width is w (to within a hundredth of a factor of ten), or null. */
function crossing(plan: JourneyPlan, w: number, t0: number, t1: number): number | null {
  for (const l of plan.legs) {
    if (l.t1 < t0 || l.t0 > t1 || l.kind === "travel") continue;
    if (l.kind === "rest") {
      if (Math.abs(lg(l.w / w)) < 0.01) return Math.max(l.t0, t0);
      continue;
    }
    const lo = Math.min(l.w0, l.w1);
    const hi = Math.max(l.w0, l.w1);
    if (w < lo * 0.977 || w > hi * 1.023) continue;
    const D = Math.abs(lg(l.w1 / l.w0));
    const tt = l.t0 + timeOf(effOf(l.gaps, D), effOf(l.gaps, Math.min(D, Math.abs(lg(w / l.w0))))) * l.k;
    if (tt >= t0 - 1e-9 && tt <= t1 + 1e-9) return tt;
  }
  return null;
}

/** The picture's width at journey time t. */
export function widthAt(plan: JourneyPlan, t: number): number {
  const tt = Math.max(0, Math.min(plan.total_s, t));
  let found: JourneyLeg | undefined;
  for (const l of plan.legs) if (tt >= l.t0 - 1e-12) found = l;
  const l = found ?? plan.legs[0]!;
  if (l.kind === "rest") return l.w;
  if (tt >= l.t1) return l.w1;
  // Down to the strand over the flight's first part, then level.
  if (l.kind === "travel") return l.w0 * (l.w1 / l.w0) ** smooth((tt - l.t0) / (l.t1 - l.t0) / TRAVEL_DOWN);
  const D = Math.abs(lg(l.w1 / l.w0));
  const p = realOf(l.gaps, travelled(effOf(l.gaps, D), (tt - l.t0) / l.k));
  return l.w0 * 10 ** (l.w1 < l.w0 ? -p : p);
}

/** An even way that starts and stops softly over a quarter of it at each end: the sky's turn stood still between one picture
 * and the next (28 Dec 2026). */
function softEnds(x: number): number {
  const a = 0.25;
  const v = 1 / (1 - a);
  return x < a ? (v * x * x) / (2 * a) : x > 1 - a ? 1 - (v * (1 - x) ** 2) / (2 * a) : v * (x - a / 2);
}

const POLE: Vec3 = [0, 0, 1];
function aimAt(plan: JourneyPlan, entry: number, t: number, w: number): { dir: Vec3; up: Vec3; pole: Vec3 } {
  const s = plan.slant;
  if (s && (entry === s.low || entry === s.low - 1) && t > s.t[0] && t < s.t[1]) {
    // By how far the zoom has gone as it is travelled: a gap crossed in one fade is a few factors of ten in a moment, and by
    // the width alone the turn raced through it with them (the whole sky swung round in a second, 27 Dec 2026).
    const [g0, g1] = [gone(plan, s.t[0]), gone(plan, s.t[1])];
    const u = softEnds(Math.max(0, Math.min(1, (gone(plan, t) - g0) / Math.max(1e-9, g1 - g0))));
    const at = turnBetween(s.from, s.to, u);
    const pole = slerp(POLE, takenUp(s.m, POLE), u);
    return entry === s.low ? { dir: broughtDown(s.m, at.dir), up: broughtDown(s.m, at.up), pole: broughtDown(s.m, pole) } : { ...at, pole };
  }
  const keys = plan.keys[entry]!;
  if (t <= keys[0]!.t || keys.length === 1) return { dir: keys[0]!.dir, up: squareUp(keys[0]!.up, keys[0]!.dir), pole: POLE };
  const last = keys[keys.length - 1]!;
  if (t >= last.t) return { dir: last.dir, up: squareUp(last.up, last.dir), pole: POLE };
  let j = 0;
  while (j < keys.length - 2 && t > keys[j + 1]!.t) j++;
  const k0 = keys[j]!;
  const k1 = keys[j + 1]!;
  // Eased by the width, not the clock, so the line of sight is tied to how far the zoom has gone.
  const span = lg(k1.w / k0.w);
  const u = Math.abs(span) > 1e-9 ? Math.max(0, Math.min(1, lg(w / k0.w) / span)) : (t - k0.t) / (k1.t - k0.t);
  return { ...roundThePole(k0, k1, u), pole: POLE };
}

const frameOf = (dir: Vec3, up: Vec3) => ({ dir: norm(dir), up: squareUp(up, norm(dir)) });
/** From one view to another by the one turn that takes the first onto the second, `u` of it done. */
function turnBetween(a: { dir: Vec3; up: Vec3 }, b: { dir: Vec3; up: Vec3 }, u: number): { dir: Vec3; up: Vec3 } {
  const [ra, rb] = [cross(a.up, a.dir), cross(b.up, b.dir)];
  // The turn's axis is what is left of it against its own inverse; at a half turn, the halfway line of any axis it moves.
  const cos = Math.max(-1, Math.min(1, (dot(a.dir, b.dir) + dot(a.up, b.up) + dot(ra, rb) - 1) / 2));
  const by = [cross(a.dir, b.dir), cross(a.up, b.up), cross(ra, rb)];
  let axis: Vec3 = [0, 1, 2].map((k) => by[0]![k]! + by[1]![k]! + by[2]![k]!) as Vec3;
  if (Math.hypot(...axis) < 1e-6) {
    if (cos > 0) return b;
    const half = ([[a.dir, b.dir], [a.up, b.up], [ra, rb]] as const).map(([p, q]) => [p[0] + q[0], p[1] + q[1], p[2] + q[2]] as Vec3);
    axis = half.sort((p, q) => Math.hypot(...q) - Math.hypot(...p))[0]!;
  }
  const n = norm(axis);
  const by_rad = Math.acos(cos) * u;
  return { dir: turned(a.dir, n, by_rad), up: turned(a.up, n, by_rad) };
}

/** From one view to another about the same pole as a turntable goes, round and up or down apart, so two level views stay
 * level all the way between. The shortest arc from one to the other rolled the picture over and back, most of all where it
 * passed near the pole (the last stretch down to a world, 27 Dec 2026). */
function roundThePole(a: { dir: Vec3; up: Vec3 }, b: { dir: Vec3; up: Vec3 }, u: number): { dir: Vec3; up: Vec3 } {
  const read = (k: { dir: Vec3; up: Vec3 }) => {
    const d = norm(k.dir);
    // From straight above or below, the bottom of the picture is the side it is seen from.
    const s = Math.hypot(d[0], d[1]) > 1e-6 ? d : ([-k.up[0] * Math.sign(d[2]), -k.up[1] * Math.sign(d[2]), 0] as Vec3);
    const yaw = Math.atan2(s[1], s[0]);
    const pitch = Math.asin(Math.max(-1, Math.min(1, d[2])));
    const [right, up] = level(yaw, pitch);
    const v = squareUp(k.up, d);
    return { yaw, pitch, roll: Math.atan2(-dot(v, right), dot(v, up)) };
  };
  const [p, q] = [read(a), read(b)];
  const yaw = p.yaw + u * around(q.yaw - p.yaw);
  const pitch = p.pitch + u * (q.pitch - p.pitch);
  const roll = p.roll + u * around(q.roll - p.roll);
  const [right, up] = level(yaw, pitch);
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  return {
    dir: [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)],
    up: [up[0] * c - right[0] * s, up[1] * c - right[1] * s, up[2] * c - right[2] * s],
  };
}
/** The right and the up of a level picture seen from (yaw, pitch). */
const level = (yaw: number, pitch: number): [Vec3, Vec3] => [
  [-Math.sin(yaw), Math.cos(yaw), 0],
  [-Math.sin(pitch) * Math.cos(yaw), -Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch)],
];
/** An angle the short way round, -π to π. */
const around = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const smooth = (x: number) => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};

// --- the flight along the strands (GZM2) -------------------------------------------------------------------------
// Alex, 23 Dec 2026: "travelling and zooming along the filament to reach the right point before zooming in would look
// awesome". The place the camera looks at goes along the kernel's way, from the way in to the galaxy, while the camera
// follows behind and above it; over the last part it comes round to where the zoom starts. Straight keeps one heading, from
// end to end; cinematic takes the way's own bends and goes lower. An artist's choice of numbers, not physics.
/** How wide the flight is flown, m: narrow enough for the strands to go by. */
export const TRAVEL_WIDTH_M = 55e6 * constant("pc");
/** The share of the flight spent coming down to that. */
const TRAVEL_DOWN = 0.5;
/** Its length at stately pace, s: so long and so much for each Mpc, no more than the last. */
export const TRAVEL_S = { least: 6, per_mpc: 0.09, most: 16 } as const;
const travelSeconds = (mpc: number) => Math.min(TRAVEL_S.most, TRAVEL_S.least + TRAVEL_S.per_mpc * mpc);
/** Where the camera starts to come round to the zoom's own line of sight, as a share of the flight. */
const TRAVEL_ROUND = 0.4;
/** How much lower the cinematic path skims, radians. */
const TRAVEL_DIP = 0.26;
/** How far ahead and behind the cinematic path reads its heading, as a share of the way. */
const TRAVEL_AHEAD = 0.18;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const wrapped = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** The turn about the pole a camera behind a heading has; null for a heading (nearly) along the pole. */
const behind = (h: Vec3): number | null => (Math.hypot(h[0], h[1]) < 0.15 * Math.hypot(h[0], h[1], h[2]) ? null : Math.atan2(-h[1], -h[0]));

function travelOf(route: readonly Vec3[] | null | undefined, good: Vec3): JourneyTravel | null {
  if (!route || route.length < 2) return null;
  const end = route[route.length - 1]!;
  let way = route.map((p) => sub(p, end));
  // Bends finer than the camera should follow are taken out; the ends hold.
  for (let k = 0; k < 2; k++) way = way.map((p, i) => (i === 0 || i === way.length - 1 ? p : ([0, 1, 2].map((q) => (way[i - 1]![q]! + 2 * p[q]! + way[i + 1]![q]!) / 4) as unknown as Vec3)));
  let length_mpc = 0;
  for (let i = 1; i < way.length; i++) length_mpc += Math.hypot(...sub(way[i]!, way[i - 1]!));
  if (!(length_mpc > 0)) return null;
  const az = Math.atan2(good[1], good[0]);
  const round = wrapped(az - (behind(sub(way[way.length - 1]!, way[0]!)) ?? az));
  return { t0: 0, t1: 0, way, length_mpc, turn: round > 0 ? -1 : 1 };
}

/** The way at a share s of it (0 the way in, 1 the galaxy): a smooth curve through its places (Catmull-Rom). */
function wayAt(way: readonly Vec3[], s: number): Vec3 {
  const n = way.length - 1;
  const x = Math.max(0, Math.min(1, s)) * n;
  const i = Math.min(n - 1, Math.floor(x));
  const f = x - i;
  const [p1, p2] = [way[i]!, way[i + 1]!];
  const p0 = way[i - 1] ?? p1;
  const p3 = way[i + 2] ?? p2;
  return [0, 1, 2].map((q) => p1[q]! + 0.5 * f * (p2[q]! - p0[q]! + f * (2 * p0[q]! - 5 * p1[q]! + 4 * p2[q]! - p3[q]! + f * (3 * (p1[q]! - p2[q]!) + p3[q]! - p0[q]!)))) as unknown as Vec3;
}

/** The camera on the flight: `dir` is the zoom's own line of sight, `yaw` how much of its turn is the cinematic swing's. */
function travelling(plan: JourneyPlan, t: number, dir: Vec3, yaw: number, swing: number): { dir: Vec3; up: Vec3; off_mpc: Vec3; slice: Vec3 } | null {
  const v = plan.travel;
  if (!v || t >= v.t1) return null;
  const x = Math.max(0, (t - v.t0) / (v.t1 - v.t0));
  // Off gently, steady, and gently in.
  const r = 0.25;
  const s = x < r ? (x * x) / (2 * r * (1 - r)) : x > 1 - r ? 1 - (1 - x) ** 2 / (2 * r * (1 - r)) : (x - r / 2) / (1 - r);
  const off_mpc = wayAt(v.way, s);
  const chord = sub(v.way[v.way.length - 1]!, v.way[0]!);
  const az = Math.atan2(dir[1], dir[0]);
  const way = behind(chord) ?? wrapped(az - yaw);
  const here = behind(sub(wayAt(v.way, s + TRAVEL_AHEAD), wayAt(v.way, s - TRAVEL_AHEAD)));
  const bend = here === null ? 0 : wrapped(here - way) * swing;
  const b = smooth((x - TRAVEL_ROUND) / (1 - TRAVEL_ROUND));
  // The swing's share is added after the turn is measured, so changing the path on the way never sends it the other way round.
  const a = way + bend + b * (wrapped(az - yaw - way) + yaw - bend);
  const el = Math.asin(Math.max(-1, Math.min(1, dir[2]))) - TRAVEL_DIP * swing * Math.sin(Math.PI * x) ** 2;
  const d: Vec3 = [Math.cos(el) * Math.cos(a), Math.cos(el) * Math.sin(a), Math.sin(el)];
  // The slice lies along the way, turned toward the eye, and comes to face it as the camera comes round.
  const c = norm(chord);
  const k = dot(d, c);
  return { dir: d, up: squareUp([0, 0, 1], d), off_mpc, slice: slerp([d[0] - k * c[0], d[1] - k * c[1], d[2] - k * c[2]], d, b) };
}

// --- the cinematic path (GZM1) -----------------------------------------------------------------------------------
// The straight zoom, swung: the same widths at the same times, with the camera coming round the destination, rising
// over it and skimming low, the destination drifting off the picture's middle and back. All of it is a function of how
// far the journey has gone in factors of ten, so it rests when the zoom rests and has died away exactly where the
// journey ends. An artist's choice of numbers, not physics.
/** How far round the camera starts, and how much it rises and dips, radians. */
export const SWING_YAW = 1.9;
export const SWING_TILT = 0.45;
/** How far the destination drifts from the middle, right or left and up, as parts of the picture's width. */
export const SWING_DRIFT: readonly [number, number] = [0.26, 0.1];
/** A journey of fewer factors of ten than this swings in proportion, so a short hop never whips round. */
export const SWING_FULL_DECADES = 6;
/** The camera's highest and lowest tilt over the plane while swung (a line of sight already past them keeps its own). */
const SWING_HIGH = 1.35;
const SWING_LOW = 0.05;

/** Factors of ten gone by time t, as travelled in time (gaps at their seen length). */
function gone(plan: JourneyPlan, t: number): number {
  let sum = 0;
  for (const l of plan.legs) {
    if (l.kind !== "move" || t <= l.t0) continue;
    sum += travelled(effOf(l.gaps, Math.abs(lg(l.w1 / l.w0))), (t - l.t0) / l.k);
  }
  return sum;
}

/** Turn v about the unit axis k. */
function turned(v: Vec3, k: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const x = cross(k, v);
  const d = dot(k, v) * (1 - c);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
}

interface Swing {
  yaw: number;
  tilt: number;
  pan: [number, number];
}
/**
 * The swing at time t. On the ground (the site) there is nothing to swing round, so the turn has ended by its first
 * frame; the drift has ended by the world's, whose globe is always in the middle of its screen.
 */
function swingAt(plan: JourneyPlan, t: number, amount: number): Swing | null {
  if (!(amount > 0) || plan.reduced) return null;
  const before = (r: LadderRung) => plan.path.find((e) => e.side !== "up" && rungRank(e.rung) >= rungRank(r))?.t_in ?? plan.total_s;
  const part = (until: number) => {
    const all = gone(plan, until);
    return all > 1e-9 ? { p: Math.min(1, gone(plan, t) / all), size: Math.min(1, all / SWING_FULL_DECADES) * amount } : { p: 1, size: 0 };
  };
  const turn = part(before("site"));
  const drift = part(before("world"));
  // Eased at the end, so a turn that ends while the zoom goes on does not stop dead.
  const ease = (p: number) => smooth(1 - p);
  const sin = Math.sin(Math.PI * drift.p);
  return {
    yaw: (plan.travel?.turn ?? 1) * SWING_YAW * turn.size * ease(turn.p),
    tilt: SWING_TILT * turn.size * Math.sin(2 * Math.PI * turn.p) * Math.min(1, 4 * ease(turn.p)),
    pan: [SWING_DRIFT[0] * drift.size * sin * sin * Math.sin(2 * Math.PI * drift.p), SWING_DRIFT[1] * drift.size * sin * sin],
  };
}

/** A line of sight and its up, swung: turned about the pole, then tipped over or under. */
function swung(dir: Vec3, up: Vec3, s: Swing, pole: Vec3): { dir: Vec3; up: Vec3 } {
  const d = turned(dir, pole, s.yaw);
  const u = turned(up, pole, s.yaw);
  const high = dot(d, pole);
  const out = cross(pole, d);
  const flat = Math.hypot(out[0], out[1], out[2]);
  if (flat < 1e-6) return { dir: d, up: u };
  const el = Math.atan2(high, flat);
  const to = Math.max(Math.min(el, SWING_LOW), Math.min(Math.max(el, SWING_HIGH), el + s.tilt));
  // About the level axis on the right of the line of sight: a turn by -a lifts the eye by a.
  const right: Vec3 = [out[0] / flat, out[1] / flat, out[2] / flat];
  return { dir: norm(turned(d, right, el - to)), up: norm(turned(u, right, el - to)) };
}

/** The line of sight a journey has where its picture is first `width_m` wide on the way in, target to eye. */
export function towardAt(plan: JourneyPlan, width_m: number, swing = 0): Vec3 {
  let [lo, hi] = [0, plan.total_s];
  for (let k = 0; k < 50; k++) {
    const t = (lo + hi) / 2;
    if (widthAt(plan, t) > width_m) lo = t;
    else hi = t;
  }
  return journeyAt(plan, hi, swing).views.at(-1)!.eye_dir;
}

/**
 * The journey at time t (clamped to the journey). `swing` is how cinematic the path is, 0 straight to 1 (the player
 * eases it when the choice is changed on the way); left out, as the way in says.
 */
export function journeyAt(plan: JourneyPlan, t: number, swing = plan.approach.path === "cinematic" ? 1 : 0): JourneyFrame {
  const tt = Math.max(0, Math.min(plan.total_s, t));
  const w = widthAt(plan, tt);
  let front = 0;
  for (const s of plan.seams) if (tt >= s.t) front = s.to_entry;
  const sw = swingAt(plan, tt, swing);
  const pan = sw && Math.hypot(sw.pan[0], sw.pan[1]) > 1e-6 ? sw.pan : null;
  const cam = (entry: number, width: number, opacity: number): JourneyCamera => {
    const e = plan.path[entry]!;
    const aim = aimAt(plan, entry, tt, width);
    const { dir, up } = sw ? swung(aim.dir, aim.up, sw, aim.pole) : aim;
    const fly = e.rung === "web" ? travelling(plan, tt, dir, sw?.yaw ?? 0, swing) : null;
    return { entry, rung: e.rung, ...(e.target ? { target: e.target } : {}), width_m: width, eye_dir: dir, up, opacity, ...(pan ? { pan } : {}), ...(fly ? { eye_dir: fly.dir, up: fly.up, off_mpc: fly.off_mpc, slice: fly.slice } : {}) };
  };
  const seam = plan.seams.find((s) => tt > s.fade[0] && tt < s.fade[1]);
  // Across a gap each view holds at its own edge (the one above at its floor, the one below at its widest).
  const inW = seam ? (seam.in_m ?? (seam.gap ? Math.min(w, seam.gap.lo_m) : w)) : w;
  const outW = seam ? (seam.out_m ?? (seam.gap ? Math.max(w, seam.gap.hi_m) : w)) : w;
  const views = seam ? [cam(seam.to_entry, inW, 1), cam(seam.from_entry, outW, 1 - smooth((tt - seam.fade[0]) / (seam.fade[1] - seam.fade[0])))] : [cam(front, w, 1)];
  const stop = plan.stops.find((s) => tt >= s.t - 1e-9 && tt <= s.t + (s.hold_s ?? 0) + 1e-9) ?? null;
  const leg = plan.legs.find((l) => tt >= l.t0 && tt < l.t1);
  const moving = !stop && !!leg && leg.kind !== "rest";
  const a = plan.approach;
  const hud = a.hud === "viewer" ? null : a.hud === "always" ? true : a.hud === "never" ? false : !!stop;
  const words = stop ? a.words : "none";
  return { t: tt, entry: front, rung: plan.path[front]!.rung, width_m: w, views, stop, moving, hud, words, ring: !!stop && !(hud === false && words === "none"), width_line: moving && a.hud !== "never", at: pan ?? [0, 0], done: tt >= plan.total_s };
}

/** What Go on and Back up need of a played thing: its rests and its length. A journey and a ride (ride.ts) both are. */
export interface Rests {
  stops: readonly { t: number; hold_s: number | null }[];
  total_s: number;
}

/** Journey time as far as the player may go: up to the first stop waiting on Go on that has not been pressed past.
 * `released` counts the presses of Go on so far. */
export function journeyHold(plan: Rests, t: number, released: number): number {
  const waits = plan.stops.filter((s) => s.hold_s === null);
  const at = waits[released];
  return Math.max(0, Math.min(t, at ? at.t : plan.total_s));
}

/** Back up (5.5): the time of the stop before t (0 when there is none), and how many Go on presses it leaves. */
export function stopBefore(plan: Rests, t: number): { t: number; released: number } {
  const before = plan.stops.filter((s) => s.t < t - 1e-6);
  const s = before.at(-1);
  if (!s) return { t: 0, released: 0 };
  return { t: s.t, released: plan.stops.filter((x) => x.hold_s === null && x.t < s.t).length };
}
