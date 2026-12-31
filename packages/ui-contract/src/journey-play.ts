// The journey played (GZ3 and GZ8, first part: design/SSE4-grand-zoom-design.md sections 5.3 to 5.7). journey.ts lays a
// journey out and says, for any journey time, each view's camera; this file is what the shell's player and the
// views' journey ports need besides: how far the player may go while a view is still reading (5.4), the place line
// as the progress bar (5.5), the one line of width while moving (5.7), and each travelled view's own answer to "put
// your camera here" (the web cube's eye, the galaxies nearby's turn and reach). Pure: no clock, no DOM. Presentation
// only: never read by physics, never in the state hash.
import { say, sayNumber } from "./figures.ts";
import { constant } from "./sheet.ts";
import { RUNGS, RUNG_INFO, RUNG_WORDS, rungRank, type LadderRung } from "./approach.ts";
import { widthAt, type JourneyCamera, type JourneyFrame, type JourneyPlan } from "./journey.ts";
import type { NearbyTurn } from "./galaxies-nearby.ts";
import { readyLine, warmPlan, type BuildTimes, type WarmHost, type WarmItem } from "./settle.ts";
import { headOf, lookOfHead, rollFor, upOfRoll } from "./free-camera.ts";
import { KEEP_ALL, type Pose, type Vec3 } from "./pose.ts";

const MPC = 1e6 * constant("pc");

/** A hair before a seam: where the player holds while the incoming view is still reading (5.4: never half-faded). */
export const SEAM_HOLD_S = 1e-3;

/**
 * A level's answer to "are you ready" (visual flourish FL5, design SSE4-visual-flourish-design.md section 6): its
 * proper picture, a coarse one, or not yet. A coarse picture says how many things it shows and how many the proper
 * picture shows of the same (null when that is not known yet): by Alex's filled-in rule of 27 Nov it must show the
 * same things in the same places, so one with fewer, or one that cannot say, is not travelled on.
 */
export type LevelAnswer = { state: "proper" } | { state: "coarse"; things: number; of: number | null } | { state: "none" };

/** How the journey is being played: gone early (Go pressed before every level was ready), or for film. */
export interface PlayHow {
  early: boolean;
  film: boolean;
  /** The levels, by entry, the camera goes on into though they are not read: the level above is drawn there until they
   * are (`lateLight`). No picture waits for the kernel (Alex and DraigLlofrudd, 31 Dec 2026). A film still waits. */
  through?: readonly boolean[];
}
const WAITS: PlayHow = { early: false, film: false };

const answerOf = (a: boolean | LevelAnswer | undefined): LevelAnswer => (a === true ? { state: "proper" } : a === false || a === undefined ? { state: "none" } : a);

/** Whether a coarse picture keeps the filled-in rule: the same things as the proper one, none fewer. */
export function coarseFits(a: LevelAnswer): boolean {
  return a.state === "coarse" && a.of !== null && a.things >= a.of && a.things > 0;
}

/** Whether the journey may travel into this level now: on its proper picture always; on a coarse one only when it
 * went early, never for film (a capture never holds a stand-in), and only when the coarse picture fits. */
export function levelPasses(a: boolean | LevelAnswer | undefined, how: PlayHow = WAITS): boolean {
  const x = answerOf(a);
  return x.state === "proper" || (x.state === "coarse" && how.early && !how.film && coarseFits(x));
}

/**
 * What a level shows when the journey is in it: the proper picture, the coarse one, or the journey holds. A level
 * travelled into on its coarse picture keeps it until the journey is at rest (a stop or the end), then settles onto
 * the proper one (design 6: "settles at the next stop"); film never shows the coarse one.
 */
export function levelShows(a: boolean | LevelAnswer | undefined, how: PlayHow, was: "proper" | "coarse" | null, at_rest: boolean): "proper" | "coarse" | "hold" {
  const x = answerOf(a);
  const proper = x.state === "proper";
  if (how.film) return proper ? "proper" : "hold";
  if (was === "coarse") return proper ? (at_rest ? "proper" : "coarse") : coarseFits(x) ? "coarse" : "hold";
  if (proper) return "proper";
  return how.early && coarseFits(x) ? "coarse" : "hold";
}

/**
 * The longest step the journey's clock takes in one frame, s. Past it a frame is a stall (a tab left and come back to),
 * not a slow device, and the journey does not jump on.
 */
export const JOURNEY_STEP_MAX_S = 1;

/**
 * Where the journey's clock goes in one frame that took `dt_s` of the page's time: on at the page's pace, so a slow
 * device plays the journey at its real length rather than in slow motion. Never past a seam unseen: the last frame
 * before a fade lands at its very edge (the level above at its closest, alone), and the fade is crossed in thirds, so
 * every level blends into the next on every device (the fade is the journey's picture, never a cut).
 * Before, each frame moved the clock at most 0.1 s: on a software GPU the web's glowing True (V9w4) drew a frame in
 * about 0.75 s, seconds on CI, and the journey played seven or more times slower than it is (journey e2e's seam waits,
 * red on main from 18 Dec 2026).
 */
export function journeyStep(plan: JourneyPlan, t: number, dt_s: number): number {
  let next = t + Math.max(0, Math.min(JOURNEY_STEP_MAX_S, dt_s));
  for (const s of plan.seams) {
    const [lo, hi] = s.fade;
    const third = (hi - lo) / 3;
    if (!(third > 0)) continue;
    const edge = lo - SEAM_HOLD_S;
    // Arriving at a fade: a frame at its edge first, then into it a third at a time. A step shorter than that third is seen
    // blending without the stop, which cost it the rest of the step: a hitch at every seam (a 4K film, 30 Dec 2026).
    if (t < edge && next > edge && next - t > third) next = edge;
    else if (t >= edge && t < hi) next = Math.min(next, Math.max(t, lo) + third);
  }
  return next;
}

/**
 * How far the player may go while views are still reading (design 5.4): never into the fade of a rung whose view
 * cannot be shown. The first rung that does not pass holds the journey just before its seam; when it is the first
 * rung of all, the journey holds at its start. `ready[i]` is the port's answer for `plan.path[i]` (true for proper).
 */
export function readyHold(plan: JourneyPlan, t: number, ready: readonly (boolean | LevelAnswer | undefined)[], how: PlayHow = WAITS): { t: number; waiting: number | null } {
  for (let i = 0; i < plan.path.length; i++) {
    if (levelPasses(ready[i], how) || (!how.film && how.through?.[i])) continue;
    const e = plan.path[i]!;
    const cap = i === 0 ? 0 : Math.max(0, e.t_in - SEAM_HOLD_S);
    if (t >= cap) return { t: cap, waiting: i };
    return { t, waiting: null };
  }
  return { t, waiting: null };
}

/**
 * The levels' shares of the picture where some are not in yet: what a level is late with is the level's above it, so the
 * rough picture stays until the finer one comes and the light is never short. `lit`: how far each has come up, 0 to 1.
 */
export function lateLight(shares: readonly number[], lit: readonly number[]): number[] {
  const out = [...shares];
  for (let i = out.length - 1; i > 0; i--) {
    const late = out[i]! * (1 - Math.max(0, Math.min(1, lit[i]!)));
    out[i]! -= late;
    out[i - 1]! += late;
  }
  return out;
}

/** The web behind the galaxies nearby goes as the picture closes in on ours, metres across: whole, then gone. It is put at
 * its own middle grey whatever is in front (a mapped colour, not light), so left whole it shone brighter again as the
 * picture turned to our galaxy (fudge UR4-web-sinks). */
export const WEB_SINKS = { whole: 3e23, gone: 1e22 } as const;
export function webSinks(width_m: number): number {
  const k = Math.max(0, Math.min(1, Math.log(width_m / WEB_SINKS.gone) / Math.log(WEB_SINKS.whole / WEB_SINKS.gone)));
  return k * k * (3 - 2 * k);
}

// --- warming up the way down (FL7's journey use, design 6A) ------------------------------------------------------

/** The design's first-time estimates for a level's reads on a desktop, ms (GZ0: the web cube with its galaxies 4 to
 * 8 s, the neighbourhood 8.7 s). A device's own times replace them after one run (`BuildTimes`). */
export const JOURNEY_BUILD_MS: Partial<Record<LadderRung, number>> = { web: 6000, cluster: 8700, stars: 9000 };
const kindOf = (r: LadderRung) => `journey.${r}`;

/** The levels still to be made ready, as the warm-up's list: each with when the journey will need it, the one on
 * screen first. */
export function journeyWarm(plan: JourneyPlan, frame: Pick<JourneyFrame, "entry"> & { t: number }, ready: readonly (boolean | LevelAnswer | undefined)[]): WarmItem[] {
  const out: WarmItem[] = [];
  plan.path.forEach((e, i) => {
    if (answerOf(ready[i]).state === "proper") return;
    out.push({ key: `journey:${i}:${e.rung}`, kind: kindOf(e.rung), needed_in_s: Math.max(0, (i === 0 ? 0 : e.t_in) - frame.t), on_screen: i === frame.entry, distance: Math.abs(i - frame.entry) });
  });
  return out;
}

/**
 * Which level may read now. The kernel answers one read at a time, so a level read out of turn only delays the one
 * needed first: the levels read one after another in the order the journey needs them, the one on screen first,
 * under the warm-up's hold-backs (a viewer who opened a journey asked for it, so a hot device still reads the next).
 * Returns the path entry, or null when every level is ready.
 */
export function journeyReadNext(plan: JourneyPlan, frame: Pick<JourneyFrame, "entry"> & { t: number }, ready: readonly (boolean | LevelAnswer | undefined)[], host: WarmHost): number | null {
  const next = warmPlan(journeyWarm(plan, frame, ready), host)[0];
  return next ? Number(next.key.split(":")[1]) : null;
}

/** The wait's one line (design 6A), "Getting the way down ready: about 15 seconds, 1 of 2 levels.", from this
 * device's times for the levels still to come and how long the one reading now has been at it. */
export function journeyWaitLine(plan: JourneyPlan, ready: readonly (boolean | LevelAnswer | undefined)[], times: Pick<BuildTimes, "estimate">, reading_ms = 0): string {
  let left = 0;
  let about = false;
  let done = 0;
  let first = true;
  plan.path.forEach((e, i) => {
    if (answerOf(ready[i]).state === "proper") return void (done += 1);
    const est = times.estimate(kindOf(e.rung), JOURNEY_BUILD_MS[e.rung] ?? 2000);
    about ||= est.about;
    left += first ? Math.max(500, est.ms - reading_ms) : est.ms;
    first = false;
  });
  return readyLine("the way down", done, plan.path.length, left, about);
}

/** The start level's slow turn while the way down gets ready (design 6A: something worth watching), radians about the
 * page's up, as the web cube's own screen turns. Once the journey goes, the turn eases back to the journey's line of
 * sight within half a second, so the camera the plan gives is the one drawn by the time anything else is. */
export const START_TURN_RAD_S = 0.12;
export function startTurn(angle: number, dt_s: number, turning: boolean): number {
  if (turning) return angle + START_TURN_RAD_S * dt_s;
  const w = Math.atan2(Math.sin(angle), Math.cos(angle));
  const back = w * Math.max(0, 1 - dt_s / 0.07);
  return Math.abs(back) < 1e-3 ? 0 : back;
}

/** A line of sight turned about the page's up (z), for the start level's slow turn. */
export function turnedAboutUp(d: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c * d[0] - s * d[1], s * d[0] + c * d[1], d[2]];
}

/** One step of the place line drawn as the journey's progress bar (5.5): passed in ink, in view in the accent, to
 * come pencilled; a rung no view draws yet is pencilled and says why. */
export interface JourneyStep {
  rung: LadderRung;
  words: string;
  state: "passed" | "current" | "coming" | "held" | "off";
  /** The entry of the plan this step is (absent for a rung the journey does not pass). */
  entry?: number;
  /** Why a held rung is passed over. */
  why?: string;
}

/** The seven rungs as the progress bar, for one moment of the journey. Rungs above the start and below the end are
 * "off" (drawn faint, still pressable to start a new journey there in a later package). */
export function journeySteps(plan: JourneyPlan, frame: Pick<JourneyFrame, "entry">): JourneyStep[] {
  const first = rungRank(plan.path[0]!.rung);
  const last = rungRank(plan.path.at(-1)!.rung);
  return RUNGS.map((rung) => {
    const words = RUNG_WORDS[rung];
    const entry = plan.path.findIndex((p) => p.rung === rung);
    if (entry >= 0) return { rung, words, entry, state: entry < frame.entry ? "passed" : entry === frame.entry ? "current" : "coming" };
    const r = rungRank(rung);
    if (r > first && r < last) return { rung, words, state: "held", why: RUNG_INFO[rung].held ?? `${words} is not drawn here yet` };
    return { rung, words, state: "off" };
  });
}

/** Which reading of a length suits a picture this wide: light years above about a light year, then the system's and
 * the world's own units (the figures door picks the rung within each). */
function aboutFor(width_m: number): { class?: string; what?: string } {
  if (width_m >= 1e16) return { class: "galaxy" };
  if (width_m >= 1e10) return { what: "orbit" };
  return {};
}

/** The one line of HUD while moving (design 5.7): the picture's width in words and as a power of ten,
 * "about 10 million light years across · 3.1 × 10²³ m". */
export function widthLine(width_m: number): { words: string; power: string; exp: number } {
  let exp = Math.floor(Math.log10(width_m));
  let lead = Math.round((width_m / 10 ** exp) * 10) / 10;
  if (lead >= 10) ((lead = 1), (exp += 1));
  const words = `${say(width_m, "length", aboutFor(width_m), { depth: "curious", sig: 2 }).text} across`;
  return { words, power: `${sayNumber(lead, 2)} × 10${superscript(exp)} m`, exp };
}
const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const superscript = (n: number) => String(n).replace(/./g, (c) => SUP[c] ?? c);

// --- our galaxy, seen from far off ---------------------------------------------------------------------------------

/**
 * How wide the picture is, m, when our galaxy starts to be drawn as itself among the galaxies nearby, and when it is
 * wholly so (Alex, 26 Dec 2026: "how do you make the link between the two?"). At 12 Mpc across, the neighbourhood's own
 * reach, a galaxy is a point or two of a screen: it comes in as the point of light it is there, and grows from that with
 * the zoom. It never fades in already large where its own level begins.
 */
export const ARRIVES_M: readonly [number, number] = [12e6 * constant("pc"), 5e6 * constant("pc")];
/** How far our galaxy has come to be drawn as itself in a picture `width_m` across: 0 not yet, 1 wholly. */
export function arrival(width_m: number): number {
  const [from, to] = ARRIVES_M;
  if (!(width_m > 0)) return 0;
  const k = Math.max(0, Math.min(1, Math.log(from / width_m) / Math.log(from / to)));
  return k * k * (3 - 2 * k);
}

// --- the ports' answers ----------------------------------------------------------------------------------------

/** The web cube's field of view, top to bottom (Web3D draws with it; its journey port aims with it). */
export const WEB_CUBE_FOV = (40 * Math.PI) / 180;

/** How far the picture's middle is from the target, in the target's own frame and the width's unit: the other way from
 * where the target sits in the picture (`pan`), across the picture's plane. */
export function panShift(cam: Pick<JourneyCamera, "eye_dir" | "up" | "pan">, width: number): Vec3 {
  if (!cam.pan) return [0, 0, 0];
  const [d, u] = [cam.eye_dir, cam.up];
  // Right is up × (towards the eye); up made square to the line of sight.
  let r: Vec3 = [u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]];
  const l = Math.hypot(r[0], r[1], r[2]) || 1;
  r = [r[0] / l, r[1] / l, r[2] / l];
  const v: Vec3 = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
  const [x, y] = [-cam.pan[0] * width, -cam.pan[1] * width];
  return [r[0] * x + v[0] * y, r[1] * x + v[1] * y, r[2] * x + v[2] * y];
}

/**
 * The web cube's camera for a journey (its port's `aim`): the eye on the line of sight from the target, at the
 * distance that shows the picture's width across the drawing's shorter side through the cube's field of view. In the
 * cube's own units (comoving Mpc), about the target given in them. The web's axes are the galactic frame's (F37), the
 * frame the journey's directions are given in for the web and the galaxies nearby alike.
 */
export function webEye(cam: Pick<JourneyCamera, "width_m" | "eye_dir" | "pan" | "off_mpc">, target: Vec3, fovY: number): { eye: Vec3; target: Vec3; dist_mpc: number } {
  const dist = cam.width_m / MPC / 2 / Math.tan(fovY / 2);
  const d = cam.eye_dir;
  // The cube's camera keeps z up, so its picture's own up is z.
  const s = panShift({ eye_dir: d, up: [0, 0, 1], ...(cam.pan ? { pan: cam.pan } : {}) }, cam.width_m / MPC);
  const o = cam.off_mpc ?? [0, 0, 0];
  const at: Vec3 = [target[0] + o[0] + s[0], target[1] + o[1] + s[1], target[2] + o[2] + s[2]];
  return { eye: [at[0] + d[0] * dist, at[1] + d[1] * dist, at[2] + d[2] * dist], target: at, dist_mpc: dist };
}

/**
 * Where the galaxy is in the web's picture while the camera flies along the strands to it (`off_mpc`): right and up of
 * the middle, as parts of the picture's width, and how far it still is. Out of view (or behind the camera) it is put at
 * the picture's edge on the side it lies, `edge` from the middle, so the mark on it points the way.
 */
export function webGoalAt(cam: Pick<JourneyCamera, "width_m" | "eye_dir" | "pan" | "off_mpc">, fovY: number, edge = 0.44): { at: [number, number]; to_go_mpc: number; seen: boolean } | null {
  if (!cam.off_mpc) return null;
  const { eye } = webEye(cam, [0, 0, 0], fovY);
  const d = cam.eye_dir;
  const flat = Math.hypot(d[0], d[1]) || 1;
  const r: Vec3 = [-d[1] / flat, d[0] / flat, 0];
  const u: Vec3 = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
  const v: Vec3 = [-eye[0], -eye[1], -eye[2]];
  const along = (k: Vec3) => v[0] * k[0] + v[1] * k[1] + v[2] * k[2];
  const deep = -along(d);
  const [x, y] = [along(r), along(u)];
  const k = 2 * Math.tan(fovY / 2) * Math.max(Math.abs(deep), 1e-9);
  const [px, py] = [x / k, y / k];
  const far = Math.max(Math.abs(px), Math.abs(py));
  const seen = deep > 0 && far <= edge;
  const s = seen || far < 1e-9 ? 1 : edge / far;
  return { at: [px * s, py * s], to_go_mpc: Math.hypot(...cam.off_mpc), seen };
}

/**
 * A journey's camera as a view port's pose (view-port.ts `ViewPort.set`, step E): the eye `width_m` across the
 * picture away from `target` (metres in the frame of `about`, z its pole), along the journey's line of sight, looking
 * at the target. `look_at` names the target where it is not the frame's centre (a star cell in the disc), so the view
 * slides to it; at the centre it is an orbit. One sum for every level a journey travels through on a port.
 */
export function journeyPose(cam: Pick<JourneyCamera, "width_m" | "eye_dir" | "up" | "pan">, at: { about: string; target_m?: Vec3; look_at?: string; fov_deg: number }): Pose {
  const dist = cam.width_m / 2 / Math.tan((at.fov_deg * Math.PI) / 360);
  const c = at.target_m ?? [0, 0, 0];
  const s = panShift(cam, cam.width_m);
  const t: Vec3 = [c[0] + s[0], c[1] + s[1], c[2] + s[2]];
  const d = cam.eye_dir;
  const eye: Vec3 = [t[0] + d[0] * dist, t[1] + d[1] * dist, t[2] + d[2] * dist];
  const r = Math.hypot(eye[0], eye[1], eye[2]) || dist;
  return {
    about: at.about,
    eye_dir: [eye[0] / r, eye[1] / r, eye[2] / r],
    eye_m: r,
    up: [...cam.up],
    fov_deg: at.fov_deg,
    exposure: { mode: "eye", ev: 0 },
    keep: [...KEEP_ALL],
    // Off the target there is nothing to name: the line of sight itself says where it looks.
    ...(cam.pan || (!at.look_at && Math.hypot(...c) > 0) ? { look: { dir: [-d[0], -d[1], -d[2]] as Vec3 } } : at.look_at ? { look: { at: at.look_at } } : {}),
  };
}

/**
 * A journey's pose on the last screen, drawn over to the view it ends on: its lens and where it looks come in evenly from
 * where that screen is seen on its own (`from_m` across: over another level the two would show one star in two places) to
 * the end, so the last picture is the card's own and nothing jumps when the
 * journey hands over (a view framing a world with its star can look past the world, not at it).
 */
export function endingOn(p: Pose, card: Pose, width_m: number, from_m: number): Pose {
  if (p.about !== card.about) return p;
  const half = (deg: number) => Math.tan((deg * Math.PI) / 360);
  const end_m = 2 * card.eye_m * half(card.fov_deg);
  const whole = Math.log(from_m / end_m);
  const k = whole > 1e-6 ? Math.max(0, Math.min(1, Math.log(from_m / width_m) / whole)) : width_m > end_m * (1 + 1e-6) ? 0 : 1;
  const u = k * k * (3 - 2 * k);
  const fov_deg = p.fov_deg + u * (card.fov_deg - p.fov_deg);
  const out: Pose = { ...p, fov_deg, eye_m: width_m / 2 / half(fov_deg) };
  // A swing off to the side (`look` already said) has its own line of sight.
  if (!card.look || p.look) return out;
  if (!("dir" in card.look)) return { ...out, look: card.look };
  const back: Vec3 = [-p.eye_dir[0], -p.eye_dir[1], -p.eye_dir[2]];
  const a = headOf(back);
  const b = headOf(card.look.dir);
  const short = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
  const dir = lookOfHead({ yaw: a.yaw + u * short(b.yaw - a.yaw), pitch: a.pitch + u * (b.pitch - a.pitch) });
  // The picture's lean stays as it is while the head turns, and comes to the card's own.
  const lean = rollFor(back, p.up);
  return { ...out, look: { dir }, up: upOfRoll(dir, lean + u * short(rollFor(card.look.dir, card.up) - lean)) };
}

/**
 * Our galaxy in the web cube (the web port's target). The cube's galaxies are the catalogue's haloes, each moved by
 * the cube's own Zel'dovich step from where it collapsed; the home galaxy is a catalogued halo at its place before
 * that step. So home in the cube is the cube galaxy with home's mass now that sits nearest home's own place: the same
 * halo, found through the step the cube applied (GZ0 measured the step at up to about 7 Mpc; GZ15 will give every
 * halo one place, and this becomes a plain look-up). Null when the cube holds no galaxy of home's mass (home below
 * the cube's light floor, or outside it).
 */
export function homeInCube(
  galaxies: readonly { position: readonly [number, number, number]; halo_msun: number }[],
  home: { position_mpc: readonly [number, number, number]; mass_msun: number },
  tolerance = 1e-6,
): { position: Vec3; moved_mpc: number } | null {
  let best: { position: Vec3; moved_mpc: number } | null = null;
  for (const g of galaxies) {
    if (!(Math.abs(g.halo_msun / home.mass_msun - 1) <= tolerance)) continue;
    const moved = Math.hypot(g.position[0] - home.position_mpc[0], g.position[1] - home.position_mpc[1], g.position[2] - home.position_mpc[2]);
    if (!best || moved < best.moved_mpc) best = { position: [g.position[0], g.position[1], g.position[2]], moved_mpc: moved };
  }
  return best;
}

// --- the chart room's levels (GZ3: system, world and site) ----------------------------------------------------------

/**
 * The levels below the galaxy, drawn by the chart room behind the player (GZ3): its own System 3D, globe and ground
 * screens, carried by their camera ports, so the journey ends on the real screen of the place, already drawn ("the
 * tracks laid in front of the train"). The room shows one screen at a time: rungs drawn by the same screen pass with no
 * seam (the camera just goes on), and a change of screen is a short dip through the page's ground while the next one
 * opens (fudge GZ-F1b, beside GZ-F1's cross-fade). The shell implements it; the player only asks.
 */
export interface JourneyRoom {
  /** The rungs the room draws for this journey, in ladder order. */
  rungs: readonly LadderRung[];
  /** Which of the room's screens draws a rung: rungs with the same answer share one screen. */
  screenOf(r: LadderRung): string;
  /** Open the screen that draws this rung, aimed where the journey first wants it; resolves once it is drawn properly
   * (ok false with why when it cannot be). */
  prepare(r: LadderRung, cam: JourneyCamera): Promise<{ ok: boolean; note?: string }>;
  /** Put the journey's camera on the screen in front (every frame it changes). `alone_m`: how wide the picture is once
   * nothing of the level above is left over this one (`aloneFrom`); until then the two must look the same way. */
  set(cam: JourneyCamera, alone_m: number): void;
  /** The journey is over: the card's own view, exactly. */
  finish(): void;
  /** The widest picture the screen drawing this rung can show, metres across, once it is prepared (GZB1: the journey
   * crosses wider widths than this by one cross-fade instead of holding the screen at its widest). Null: not known. */
  widest?(r: LadderRung): number | null;
  /** Where the world gone to lies from its star, m, in the room's own axes, once the room has drawn them (`overToWorld`).
   * Null: no world, or not known. */
  apart?(): Vec3 | null;
  /** Where the picture of the screen in front is on the page, in page pixels (GZM1: the mark on the destination goes over
   * it), and `at`, the point in it the camera looks at (off its middle where a card covers part of it). Its height is the
   * journey's width. Null: nothing drawn yet. */
  box?(): { x: number; y: number; w: number; h: number; at: readonly [number, number] } | null;
}

/** Where the camera goes over from the star to its world on the way down, in the world's distance from it: the picture is
 * this many times as wide as that where it starts, and where it has the world in the middle. */
export const OVER_TO_WORLD = [6, 1.2] as const;
/**
 * How far over it is, 0 on the star to 1 on the world, where the picture is `width_m` wide and the world `far_m` from the
 * star. Aimed at the world all the way, it lay in the middle of its star's glare as that thinned, and the star seemed to
 * turn into the planet (27 Dec 2026): the star keeps the middle until the two are well apart.
 */
export function overToWorld(width_m: number, far_m: number): number {
  if (!(far_m > 0) || !(width_m > 0)) return 1;
  const [from, to] = OVER_TO_WORLD;
  const k = Math.max(0, Math.min(1, Math.log((from * far_m) / width_m) / Math.log(from / to)));
  return k * k * (3 - 2 * k);
}

/**
 * Where the star sits in the picture as the camera goes over from it to its world: right and up of the middle, as parts of
 * the picture's width. `apart` is the world from the star, m, in the axes `cam` is said in. It leaves to its own true side.
 */
export function starAside(cam: Pick<JourneyCamera, "eye_dir" | "up">, apart: Vec3, width_m: number): [number, number] {
  const u = overToWorld(width_m, Math.hypot(...apart));
  if (!(u > 0)) return [0, 0];
  const along = (pan: [number, number]) => {
    const a = panShift({ ...cam, pan }, 1);
    return ((a[0] * apart[0] + a[1] * apart[1] + a[2] * apart[2]) * u) / width_m;
  };
  return [along([1, 0]), along([0, 1])];
}

/** Where the world itself sits in that picture: in the middle once the camera has gone over to it. */
export function worldAside(cam: Pick<JourneyCamera, "eye_dir" | "up">, apart: Vec3, width_m: number): [number, number] {
  const u = overToWorld(width_m, Math.hypot(...apart));
  if (u >= 1) return [0, 0];
  const along = (pan: [number, number]) => {
    const a = panShift({ ...cam, pan }, 1);
    return (-(a[0] * apart[0] + a[1] * apart[1] + a[2] * apart[2]) * (1 - u)) / width_m;
  };
  return [along([1, 0]), along([0, 1])];
}

/** Where the room can only show the world up close (a view framed on it), all the widths out to the stars are crossed in one
 * fade, and by the widths alone the star was gone in a quarter of a second. So the two take turns over the fade instead, as
 * shares of it: the star slides off, then the world comes in, as soon as it is out and quickly (spread to the fade's end,
 * the middle was nearly empty: 30 Dec 2026); and how far off, in picture heights from the middle. */
export const TURNS = { slide: [0.15, 0.7], world: [0.53, 0.8], off: 1.1 } as const;
const share = (s: number, [a, b]: readonly [number, number]) => {
  const k = Math.max(0, Math.min(1, (s - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/**
 * How far the star has slid off and its world come in, each 0 to 1, `s` of the way through the fade between them. Null where
 * the room's own picture is still wide enough when it is seen alone (`alone_m` across) to have shown the star and its world,
 * `far_m` apart, together: it fades in as timed.
 */
export function turnsAt(s: number, far_m: number, alone_m: number): { slide: number; world: number } | null {
  if (!(far_m > 0) || !(alone_m > 0) || alone_m > (OVER_TO_WORLD[1] * far_m) / 4) return null;
  return { slide: share(s, TURNS.slide), world: share(s, TURNS.world) };
}
/** Where the star sits as it slides off, as `starAside` says it: to its own true side, `slide` of the way out. One that ends
 * up in the picture with its world (behind it, or before it) goes only as far as it will be seen there. */
export function starSlides(cam: Pick<JourneyCamera, "eye_dir" | "up">, apart: Vec3, alone_m: number, slide: number): [number, number] {
  const [x, y] = starAside(cam, apart, alone_m);
  const k = slide * Math.min(1, TURNS.off / Math.max(1e-12, Math.hypot(x, y)));
  return [x * k, y * k];
}

/** How long the dip through the page's ground takes each way at a change of the room's screen, seconds. */
export const ROOM_DIP_S = 0.25;

/** How wide the picture is, metres, where the level above has wholly faded from over this entry (the start's, if none does). */
export function aloneFrom(plan: JourneyPlan, entry: number): number {
  const seam = plan.seams.find((s) => s.to_entry === entry);
  return widthAt(plan, seam ? seam.fade[1] : 0);
}

/**
 * Which of the views a journey frame names the room should be carried by: the room draws one picture, so in a seam
 * between two of its own rungs it follows the one most of the picture is (the outgoing view until it is half faded,
 * then the incoming one). Null when no room rung is in the frame.
 */
export function roomCam(frame: Pick<JourneyFrame, "views">, inRoom: (entry: number) => boolean): JourneyCamera | null {
  const own = frame.views.filter((v) => inRoom(v.entry));
  if (!own.length) return null;
  if (own.length === 1) return own[0]!;
  const out = own[1]!;
  return out.opacity >= 0.5 ? out : own[0]!;
}

/** The room's rungs a journey to `to` passes, given which rungs the room can draw. */
export function roomRungsFor(to: LadderRung, can: readonly LadderRung[]): LadderRung[] {
  return RUNGS.filter((r) => can.includes(r) && rungRank(r) <= rungRank(to));
}

// --- the mark on the destination (GZM1) ------------------------------------------------------------------------------

/** The mark's circle, across, in page pixels: the same at every width (Alex, 23 Dec 2026: "a fixed circle and label"). */
export const MARK_PX = 44;

/** How much of the mark shows, 1 to 0: all of it while the destination is a third of the circle or less, gone once it
 * fills two thirds: the pointer and the name stay (Alex, 26 Dec 2026). `picture_px` is how much of the page the picture's width covers. */
export function markShows(size_m: number, width_m: number, picture_px: number): number {
  const across = (size_m / width_m) * picture_px;
  return Math.max(0, Math.min(1, 2 - (3 * across) / MARK_PX));
}

/** One of the places the mark names on the way in: the galaxy, then the star, then the world (Alex, 26 Dec 2026: "the galaxy
 * name stays even when bigger that the galaxy and then swap to the star name to zoom to that - and the planet name"). */
export interface MarkGoal {
  name: string;
  within: string;
  /** How big it is across, m. */
  size_m: number;
  /** The next one takes over where the picture is this wide, m (0: none does). */
  until_m: number;
}
/** How many factors of ten of zoom one name takes to go, and the next to come. */
const MARK_SWAP_DECADES = 0.15;
/**
 * Which place the mark is on where the picture is `width_m` wide, and how much shows of its circle and of its name. The
 * circle goes when the place is as big as it is; a name stays until the next one takes over, and the last goes with its
 * circle. `goals` the widest first.
 */
export function markGoalAt(goals: readonly MarkGoal[], width_m: number, picture_px: number): { goal: MarkGoal; ring: number; label: number } | null {
  const i = goals.findIndex((g) => width_m > g.until_m);
  const goal = goals[i];
  if (!goal) return null;
  const off = (at: number | undefined) => (at && at > 0 ? Math.min(1, Math.abs(Math.log10(width_m / at)) / MARK_SWAP_DECADES) : 1);
  const swap = Math.min(off(goals[i - 1]?.until_m), off(goal.until_m));
  const ring = markShows(goal.size_m, width_m, picture_px);
  return { goal, ring: ring * swap, label: swap };
}
