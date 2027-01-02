// The director (TV23): cuts a landing's film by rules instead of by hand. The rules are a flow a person can open
// (packs/base-film, ui-contract shot-rules.ts): at each moment of the way down they say how much each camera has to show.
// This picks the cut that shows the most over the whole film at once, so it looks ahead: it leaves a good picture early
// where a better one is coming, and never cuts to a camera for less time than it takes to see it. What a rule cannot say of
// one moment alone is kept here: a picture tires, no camera follows itself, and the film keeps the steady legs and the
// speeds of the one cut by hand (`filmClock`), whichever landing that is: to a pad, into a tower's arms, onto a deck at sea.
// Pure: the same flight, rules and take give the same film.
import { mostOf, NO_CLOUD_M, speedStep, type AscentPlan, type DescentSample, type FlowDoc, type SentShot, type ShotCamera, type ShotReadings, type ShotRules, type StageHome } from "../../ui-contract/src/index.ts";
import { dealt, kindOf, type FilmKind } from "./film-take.ts";
import { FILM_CAMERAS, FILM_GLOWS_W_CM2, telemetryAt, type FilmCamera, type FilmClock, type FilmCut } from "./landing-film.ts";
import { homeSample } from "./stage-home.ts";
import { TAKEOFF_CAMERAS, type TakeoffCamera, type TakeoffCut } from "./takeoff-film.ts";

/** What is known of a way down besides its telemetry. */
export interface FilmedCraft {
  cloud: { top_m: number; base_m: number } | null;
  glow_m: number | null;
  /** Its own size, metres. */
  size_m: number;
  /** Nobody aboard: no window, no screen. */
  empty?: boolean;
  /** How far its legs are out, or the arms that take it shut, 0 to 1 at a second of the flight. */
  reach?: (t_s: number) => number;
}

/** An engine pushing less than this is off. */
const LIT = 0.01;

/** What the rules are told of each of these seconds of a flight. Its greatest are the film's own: what came before the first of them is not in it. */
export function shotReadings(tel: readonly DescentSample[], times: readonly number[], c: FilmedCraft): ShotReadings[] {
  const end = tel[tel.length - 1]!;
  const seen = [telemetryAt(tel, times[0] ?? 0), ...tel.filter((s) => s.t_s > (times[0] ?? 0))];
  const hottest = seen.reduce((a, s) => (s.heat_w_cm2 > a.heat_w_cm2 ? s : a), seen[0]!);
  const glows = hottest.heat_w_cm2 >= FILM_GLOWS_W_CM2;
  // With its engines off, and no ground under it, what it feels is the air's push.
  const airs = (s: DescentSample) => (s.thrust > LIT || s.altitude_m <= 0 ? 0 : s.decel_g);
  const hardest = seen.reduce((a, s) => Math.max(a, airs(s)), 0);
  return times.map((t_s) => {
    const s = telemetryAt(tel, t_s);
    // The first line of the burn it is in; -1 with its engines off.
    let lit = -1;
    if (s.thrust > LIT) for (const [i, x] of tel.entries()) if (x.t_s <= t_s && x.thrust <= LIT) lit = i;
    if (s.thrust > LIT) lit++;
    return {
      "craft.heating": s.heat_w_cm2 * 1e4,
      "craft.height": Math.max(0, s.altitude_m),
      "craft.falling_speed": -s.vertical_m_s,
      "craft.felt_g": s.decel_g,
      "craft.of_hottest": glows ? s.heat_w_cm2 / hottest.heat_w_cm2 : 0,
      "craft.past_hottest": !glows || t_s >= hottest.t_s ? 1 : 0,
      "craft.of_hardest_push": hardest > 0 ? airs(s) / hardest : 0,
      "craft.over_cloud": c.cloud ? s.altitude_m - c.cloud.top_m : NO_CLOUD_M,
      "craft.over_cloud_base": c.cloud ? s.altitude_m - c.cloud.base_m : NO_CLOUD_M,
      "craft.of_glow": c.glow_m ? s.altitude_m / c.glow_m : 0,
      "craft.thrust": s.thrust,
      "craft.burning_for": lit >= 0 ? Math.max(1e-3, t_s - tel[lit]!.t_s) : 0,
      "craft.to_touchdown": Math.max(0, end.t_s - t_s),
      "craft.sizes_away": Math.hypot(s.altitude_m, (end.downrange_km - s.downrange_km) * 1000) / Math.max(0.1, c.size_m),
      "craft.reaching": Math.min(1, Math.max(0, c.reach?.(t_s) ?? 0)),
      "craft.crewed": c.empty ? 0 : 1,
    };
  });
}

/** The film is weighed this often, seconds of watching. */
const STEP_S = 0.5;
export interface FilmMoments {
  /** The middle of each step, seconds of the flight. */
  t_s: number[];
  /** Where each step begins, and where the last ends. */
  edges_s: number[];
  /** Each step's length, seconds of watching. */
  long_s: number[];
  /** Which leg of the film it is in. */
  leg: number[];
}
/** The steps a film is weighed in: even in watching, a whole number of them to each of its steady legs. */
export function filmMoments(c: FilmClock): FilmMoments {
  const out: FilmMoments = { t_s: [], edges_s: [c.t_s[0]!], long_s: [], leg: [] };
  for (let i = 1; i < c.t_s.length; i++) {
    const [from, to, watched] = [c.t_s[i - 1]!, c.t_s[i]!, (c.u[i]! - c.u[i - 1]!) * c.length_s];
    const n = Math.max(1, Math.round(watched / STEP_S));
    for (let k = 0; k < n; k++) {
      out.t_s.push(from + ((to - from) * (k + 0.5)) / n);
      out.edges_s.push(from + ((to - from) * (k + 1)) / n);
      out.long_s.push(watched / n);
      out.leg.push(i - 1);
    }
  }
  return out;
}

/** A cut costs as much as this many seconds of the best picture there is. */
const CUT_COSTS_S = 1;
/** Going straight back to the camera before the last costs this many more: two cameras taking turns is soon noticed. */
const BACK_COSTS_S = 2.5;
/** In a take past the first, each camera has up to this share more or less to show in each leg. */
const TAKE_MOVES = 0.4;

const kindAs = (c: ShotCamera): FilmKind | null => kindOf({ camera: c.camera as FilmCamera, ...(c.screen ? { screen: true } : {}) });
/** The camera on the ground stays as the film's speed changes: it stands still, and what it watches only slows. The others cut there. */
const staysOn = (c: ShotCamera) => c.camera === "ground";

/**
 * The film that shows the most. `says`: what the rules make of each of `at`'s steps. `take` 1 is the rules as they stand; each
 * number past it sees things a little differently. Null where the rules leave nothing to show.
 */
export function directFilm(at: FilmMoments, says: readonly Readonly<Record<string, number>>[], rules: ShotRules, flows: readonly FlowDoc[], take = 1, without: readonly FilmKind[] = [], film?: ShotCamera["film"]): FilmCut[] | null {
  const known: readonly string[] = film === "home" ? TAKEOFF_CAMERAS : FILM_CAMERAS;
  const cams = rules.cameras.filter((c) => c.film === film && known.includes(c.camera) && !without.includes(kindAs(c)!));
  const [n, m] = [at.t_s.length, cams.length];
  if (!n || !m || says.length !== n || !says.some((s) => cams.some((c) => (s[c.shows] ?? 0) > 0))) return null;
  const moved = (v: number, leg: number) => (take > 1 ? 1 + TAKE_MOVES * (2 * dealt(take, 64 * leg + v) - 1) : 1);
  const shows = cams.map((c, v) => says.map((s, i) => Math.max(0, s[c.shows] ?? 0) * moved(v, at.leg[i]!)));
  const legEnd = at.leg.map((l) => at.leg.lastIndexOf(l) + 1);
  const legLong = at.leg.map((l) => at.long_s.reduce((a, d, i) => a + (at.leg[i] === l ? d : 0), 0));

  // best[i][v][u]: the most the film can have shown by step i with camera v ending there, after camera u (m: none before it).
  const w = m + 1;
  const best = Array.from({ length: n + 1 }, () => new Float64Array(m * w).fill(-Infinity));
  const from = Array.from({ length: n + 1 }, () => new Int32Array(m * w).fill(-1));
  for (let j = 0; j < n; j++) {
    for (let v = 0; v < m; v++) {
      const c = cams[v]!;
      // The best way to have come to this cut, for each camera it may come from.
      const come: { u: number; worth: number }[] = [];
      if (j === 0) come.push({ u: m, worth: 0 });
      else
        for (let u = 0; u < m; u++) {
          if (u === v) continue;
          let worth = -Infinity;
          for (let b = 0; b < w; b++) worth = Math.max(worth, best[j]![u * w + b]! - (b === v ? BACK_COSTS_S : 0));
          if (worth > -Infinity) come.push({ u, worth: worth - CUT_COSTS_S });
        }
      if (!come.length) continue;
      const least = Math.min(c.least_s, legLong[j]!);
      let [held, sum] = [0, 0];
      for (let i = j; i < n && (staysOn(c) || i < legEnd[j]!); i++) {
        const tired = Math.max(0, held + at.long_s[i]! / 2 - c.tires_s) / c.tires_s;
        sum += shows[v]![i]! * at.long_s[i]! * Math.max(0, 1 - tired);
        held += at.long_s[i]!;
        if (held > Math.max(c.most_s, least) + 1e-6) break;
        // Too short to be seen, unless the film or its leg ends there.
        if (held < least - 1e-6) continue;
        for (const { u, worth } of come) {
          const k = v * w + u;
          if (worth + sum > best[i + 1]![k]! + 1e-9) ((best[i + 1]![k] = worth + sum), (from[i + 1]![k] = j));
        }
      }
    }
  }
  let k = best[n]!.reduce((a, x, i) => (x > best[n]![a]! ? i : a), 0);
  if (!(best[n]![k]! > -Infinity)) return null;
  const spans: { v: number; from: number; to: number }[] = [];
  for (let i = n; i > 0; ) {
    const [v, u, j] = [Math.floor(k / w), k % w, from[i]![k]!];
    spans.unshift({ v, from: j, to: i });
    if (j === 0) break;
    // The camera before it ended at j; what stood before that one is whichever made the most of it.
    let b = 0;
    for (let x = 1; x < w; x++) if (best[j]![u * w + x]! - (x === v ? BACK_COSTS_S : 0) > best[j]![u * w + b]! - (b === v ? BACK_COSTS_S : 0)) b = x;
    k = u * w + b;
    i = j;
  }
  const stood = new Map<number, number>();
  return spans.map(({ v, from: j, to: i }): FilmCut => {
    const c = cams[v]!;
    const held = at.long_s.slice(j, i);
    const seconds = held.reduce((a, d) => a + d, 0);
    // What it was chosen for: the height of the shot counts for more than how long something lasted in it.
    const over: Record<string, number> = {};
    for (let x = j; x < i; x++) for (const [kind, much] of Object.entries(says[x]!)) over[kind] = (over[kind] ?? 0) + (much ** 4 * at.long_s[x]!) / seconds;
    for (const kind of Object.keys(over)) over[kind] = over[kind]! ** 0.25;
    // Each time a camera comes back it stands in its next place.
    const places = c.angles?.length ? c.angles : [0];
    const turn = stood.get(v) ?? (take > 1 ? Math.floor(dealt(take, 4096 + v) * places.length) : 0);
    stood.set(v, turn + 1);
    const angle = places[turn % places.length]!;
    return {
      shot: { id: mostOf(flows, c.shows, over)?.replace(/^moment\./, "") ?? "quiet", camera: c.camera as FilmCamera, ...(c.screen ? { screen: true } : {}), ...(angle ? { angle } : {}), seconds, until: { at: "touchdown" } },
      from_s: at.edges_s[j]!,
      to_s: at.edges_s[i]!,
    };
  });
}

/** A shot's camera as the rules know it. */
export const showsOf = (rules: ShotRules, camera: string, screen: boolean, film?: ShotCamera["film"]): string | null => rules.cameras.find((c) => c.film === film && c.camera === camera && !!c.screen === screen)?.shows ?? null;

/** A stage's way home as a way down, on the climb's clock: from when its engines have sent it back until the arms have it. */
export function homeTelemetry(p: Pick<AscentPlan, "gravity_m_s2">, h: StageHome): DescentSample[] {
  const most = Math.max(1, ...h.path.map((q) => q[6]!));
  return h.path.map((q, i): DescentSample => {
    const [a, b] = [h.path[Math.max(0, i - 1)]!, h.path[Math.min(h.path.length - 1, i + 1)]!];
    const dt = Math.max(1e-3, b[0]! - a[0]!);
    const level = (x: number[]) => Math.sqrt(Math.max(0, x[3]! ** 2 - x[4]! ** 2));
    // What it feels: how its speed changes, less what falling freely would do.
    const felt = Math.hypot((b[4]! - a[4]!) / dt + p.gravity_m_s2, (level(b) - level(a)) / dt);
    return { t_s: h.from_s + q[0]!, altitude_m: q[1]!, speed_m_s: q[3]!, vertical_m_s: q[4]!, downrange_km: q[2]!, decel_g: felt / 9.80665, heat_w_cm2: 0, phase: q[6]! > 0 ? "powered" : "entry", thrust: (q[7]! * q[6]!) / most };
  });
}
/** The cuts of a launch's film that watch a stage come home for the last time, before it hangs there: the first and the one past the last. */
export function wayHome(cuts: readonly TakeoffCut[]): { from: number; to: number } | null {
  let to = cuts.length - 1;
  if (!cuts[to]?.shot.home) return null;
  let from = to;
  while (from > 0 && cuts[from - 1]!.shot.home) from--;
  return to > from ? { from, to } : null;
}
/** The moments to ask the rules about for a stage's way home, and where they belong in the launch's film. The long fall runs at one steady speed, the last of it as it happens. */
export function homeMoments(cuts: readonly TakeoffCut[], p: Pick<AscentPlan, "gravity_m_s2">, h: StageHome, craft: FilmedCraft): { at: FilmMoments; told: ShotReadings[]; from: number; to: number } | null {
  const run = wayHome(cuts);
  if (!run) return null;
  const mine = cuts.slice(run.from, run.to);
  const long = (c: TakeoffCut) => Math.min(c.to_s - c.from_s, c.shot.seconds ?? Infinity);
  // The part hurried by hand, as one leg; then life.
  const k = mine.reduce((a, c, i) => (long(c) < c.to_s - c.from_s - 1e-6 ? i + 1 : a), 0);
  const legs = [mine.slice(0, k), mine.slice(k)].filter((l) => l.length).map((l) => {
    const flown = l.at(-1)!.to_s - l[0]!.from_s;
    return { to_s: l.at(-1)!.to_s, watched: flown / speedStep(flown / l.reduce((a, c) => a + long(c), 0)) };
  });
  const length_s = legs.reduce((a, l) => a + l.watched, 0);
  let done = 0;
  const at = filmMoments({ t_s: [mine[0]!.from_s, ...legs.map((l) => l.to_s)], u: [0, ...legs.map((l) => (done += l.watched) / length_s)], length_s });
  return { at, told: shotReadings(homeTelemetry(p, h), at.t_s, craft), ...run };
}
/** A launch's film with its stage's way home cut by the rules. */
export function withHome(cuts: readonly TakeoffCut[], way: { from: number; to: number }, by: readonly FilmCut[]): TakeoffCut[] {
  const mine = by.map((c): TakeoffCut => ({ shot: { id: c.shot.id, camera: c.shot.camera as unknown as TakeoffCamera, until: { on: "end" }, seconds: c.shot.seconds, home: true }, from_s: c.from_s, to_s: c.to_s }));
  return [...cuts.slice(0, way.from), ...mine, ...cuts.slice(way.to)];
}

/** A directed film as it is sent to seats that hold no rules, and read back there. */
export const sentCuts = (cuts: readonly FilmCut[]): SentShot[] => cuts.map((c) => [c.shot.id, c.shot.screen ? "screen" : c.shot.camera, c.shot.angle ?? 0, Math.round(c.to_s * 1000) / 1000]);
export function cutsSent(sent: readonly SentShot[] | undefined, from_s: number, cameras: readonly string[] = FILM_CAMERAS): FilmCut[] | null {
  if (!Array.isArray(sent) || !sent.length) return null;
  const out: FilmCut[] = [];
  let at = from_s;
  for (const s of sent) {
    if (!Array.isArray(s) || typeof s[0] !== "string" || typeof s[3] !== "number" || !(s[3] > at)) return null;
    const [id, as, angle, to_s] = s;
    if (as !== "screen" && !cameras.includes(as)) return null;
    out.push({ shot: { id, camera: as === "screen" ? "window" : (as as FilmCamera), ...(as === "screen" ? { screen: true } : {}), ...(Number.isInteger(angle) && angle > 0 ? { angle } : {}), seconds: 0, until: { at: "touchdown" } }, from_s: at, to_s });
    at = to_s;
  }
  return out;
}
