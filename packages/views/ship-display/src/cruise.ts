// The ship's display between worlds, in orbit, and between the stars (RG2), from the kernel's `flight_figures` and
// `flight_track`: how fast and how far, the burns still to come, and how long until it arrives. Pure.
import type { FlightFigure, FlightFiguresRead, FlightFigureId, StarLeg, Track, TrackPoint } from "../../../ui-contract/src/index.ts";
import { clockWords, constant, rangeWords, say, sayNumber, spanWords } from "../../../ui-contract/src/index.ts";
import { share, short, sig, ticking, type Bar, type DisplayAlarm, type DisplayFrame, type TapeMark } from "./frame.ts";
import { cross, less, norm, plus, type Lens, type V3 } from "./tube.ts";

const AU = constant("au");
const C = constant("c");
const YEAR_S = 365.25 * constant("day");
export const LIGHT_YEAR_M = C * YEAR_S;

/** A speed, in m/s or km/s. */
const speedWords = (v: number) => say(v, "speed", undefined, { sig: 3 }).text;
const fig = (f: FlightFiguresRead, id: FlightFigureId): FlightFigure | undefined => f.figures.find((x) => x.id === id);
/** To a countdown: by the clock's own tick in the last hour, in words before that. */
const until = (s: number): string => (s < 3600 ? ticking(s) : clockWords(s).toUpperCase());

/** How old the news from home is out here: the light's own time. */
const word = (f: FlightFiguresRead) => (f.light && f.light.delay_s >= 1 ? [{ says: `${f.light.name.toUpperCase()} HEARD ${clockWords(f.light.delay_s).toUpperCase()} LATE`, dim: true }] : []);

/** What is wrong now, from the kernel's own figures. */
export function cruiseAlarms(f: FlightFiguresRead): DisplayAlarm[] {
  const out: DisplayAlarm[] = [];
  const needed = fig(f, "dv_needed");
  const braking = fig(f, "braking");
  const now = fig(f, "g_now");
  const limit = fig(f, "g_peak")?.limit_g;
  if (needed?.short_m_s && needed.short_m_s > 0) out.push({ id: "fuel", level: "danger", says: "NOT ENOUGH FUEL", why: `The plan ahead needs ${speedWords(needed.short_m_s)} more than the tanks hold` });
  else if (needed?.of_tanks !== undefined && needed.of_tanks > 0.9) out.push({ id: "fuel", level: "watch", says: "TANKS NEARLY ALL SPOKEN FOR", why: `The plan ahead takes ${Math.round(needed.of_tanks * 100)}% of them` });
  if (now && limit && now.value > 1.02 * limit) out.push({ id: "g", level: "danger", says: "TOO MANY G", why: `${sayNumber(now.value, 3, { decimals: 1 })} g, and the crew's limit is ${sayNumber(limit, 3, { decimals: 1 })} g` });
  // Being committed is how every arrival goes: worth a word only while its engines are not braking it.
  if (braking?.committed && !(fig(f, "next_burn")?.under_way) && (fig(f, "next_burn") === undefined)) out.push({ id: "braking", level: "watch", says: "TOO LATE TO STOP SHORT", why: braking.words });
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === "danger" ? -1 : 1));
}

const BURN_WORDS: Record<string, string> = { depart: "DEPARTURE BURN", turnover: "TURN OVER", brake: "BRAKING", arrive: "ARRIVAL BURN", capture: "ARRIVAL BURN", correct: "COURSE CHANGE" };
const burnWords = (name: string, kind: string) => (BURN_WORDS[kind] ?? name).toUpperCase();

export function cruiseFrame(f: FlightFiguresRead, craft: string): DisplayFrame {
  const at = f.at_s;
  const to = f.voyage?.to_s ?? null;
  const [speed, range, tanks, needed, now, peak, braking] = (["speed_target", "range_target", "dv_tanks", "dv_needed", "g_now", "g_peak", "braking"] as const).map((id) => fig(f, id));
  const target = (f.target?.name ?? "").toUpperCase();
  const burns = f.burns ?? [];
  const on = burns.find((b) => b.in_s <= 0 && b.in_s + (b.length_s ?? 0) > 0);
  const next = burns.find((b) => b.in_s > 0);
  const left = to === null ? null : Math.max(0, to - at);
  // Its first burn still to come: it has not left yet.
  const waits = !!next && next === burns[0];
  const bars: Bar[] = [
    ...(needed?.of_tanks !== undefined && tanks ? [{ id: "plan", says: "PLAN USES", v: Math.min(1, needed.of_tanks), text: `${burns.some((b) => b.dv_m_s == null) ? "OVER " : ""}${share(needed.of_tanks)} OF TANKS`, bad: !!needed.short_m_s && needed.short_m_s > 0 }] : []),
    ...(braking?.of_range !== undefined && braking.of_range >= 0.01 ? [{ id: "braking", says: "TO STOP", v: Math.min(1, braking.of_range), text: braking.of_range > 1 ? "PAST IT" : `${Math.round(braking.of_range * 100)}% OF WAY` }] : []),
    ...(on ? [{ id: "burn", says: "BURN", v: on.share }] : []),
    ...(now ? [{ id: "g", says: "FELT", v: now.value / Math.max(0.01, peak?.limit_g ?? peak?.value ?? 1), text: `${now.value < 0.005 ? "0" : sayNumber(now.value, 3, { decimals: 2 })} g` }] : []),
  ];
  return {
    phase: "cruise",
    craft,
    doing: waits ? "Waiting to leave" : on ? burnWords(on.name, on.kind) : target ? `Coasting to ${f.target!.name}` : f.words || "Coasting",
    clock: left === null ? "" : `ARRIVES IN ${until(left)}`,
    about: target ? `AT ${target}` : "",
    left: speed
      ? { title: "SPEED", value: Math.max(1, Math.abs(speed.value)), says: speedWords(speed.value), decades: 0.6, least: 10, unit: 1000, short, marks: [], under: [{ says: target ? `AGAINST ${target}` : "", dim: true }, ...(tanks ? [{ says: `TANKS HOLD ${speedWords(tanks.value)}` }] : [])] }
      : null,
    right: range
      ? { title: "DISTANCE", value: Math.max(1, range.value), says: rangeWords(range.value).replace(/ \(.*\)/, ""), decades: 0.75, least: 1000, unit: range.value > 0.05 * AU ? AU : 1000, short, marks: braking && braking.value > 0 ? ([{ v: braking.value, says: "BRAKE BY", red: true }] as TapeMark[]) : [], under: [{ says: target ? `TO ${target}` : "", dim: true }, ...word(f)] }
      : null,
    bars,
    next: next ? { says: `${burnWords(next.name, next.kind)} IN`, in_s: next.in_s, in: until(next.in_s) } : left !== null && !on ? { says: "ARRIVES IN", in_s: left, in: until(left) } : null,
    alarms: cruiseAlarms(f),
    notes: f.notes,
  };
}

// ── In orbit, or with nothing planned ───────────────────────────────────────────────────────────────────────────────

/** Round a world, waiting: how high, how fast, and when it leaves if a voyage is on its log. */
export function orbitFrame(f: FlightFiguresRead, craft: string, leaves_s: number | null = null): DisplayFrame {
  const r = f.round;
  const name = (r?.name ?? "").toUpperCase();
  return {
    phase: r ? "orbit" : "drift",
    craft,
    doing: r ? `In orbit round ${r.name}` : f.words,
    clock: leaves_s !== null ? `LEAVES IN ${until(leaves_s)}` : "HOLDING",
    about: r ? `ROUND ${name}` : "",
    left: r ? { title: "SPEED", value: Math.max(1, r.speed_m_s), says: say(r.speed_m_s, "speed", undefined, { sig: 3 }).text, decades: 0.5, least: 10, short, marks: [], under: [{ says: `ROUND ${name}`, dim: true }] } : null,
    right: r ? { title: "HEIGHT", value: Math.max(1, r.height_m), says: say(r.height_m, "length", undefined, { sig: 3 }).text, decades: 0.75, least: 10, short, marks: [], under: [{ says: `OVER ${name}`, dim: true }, ...word(f)] } : null,
    bars: [],
    next: null,
    alarms: [],
    notes: f.notes,
  };
}

/** Down, and nothing leaving: a screen left on the ship's display says so. */
export function groundFrame(craft: string, world: string, at: string): DisplayFrame {
  return { phase: "ground", craft, doing: world ? `On the ground at ${world}` : "On the ground", clock: "DOWN", about: at, left: null, right: null, bars: [], next: null, alarms: [], notes: [] };
}

// ── Between the stars ───────────────────────────────────────────────────────────────────────────────────────────────

const years = (s: number) => spanWords(s).toUpperCase();
const lightYears = (m: number) => {
  const ly = m / LIGHT_YEAR_M;
  if (ly >= 0.1) return `${sayNumber(ly, 3)} LY`;
  return m > 0.05 * AU ? `${sayNumber(m / AU, 3)} AU` : rangeWords(m).toUpperCase();
};
const ofLight = (b: number) => (b >= 0.9995 ? `${sayNumber(b * 100, 3, { decimals: 4 })}% c` : b >= 0.01 ? `${sayNumber(b * 100, 3, { decimals: b > 0.99 ? 2 : 1 })}% c` : speedWords(b * C));

export function starFrame(f: FlightFiguresRead, craft: string): DisplayFrame {
  const s: StarLeg = f.star!;
  const c = s.course;
  const [from, to] = [(s.from?.name ?? "").toUpperCase(), (s.to?.name ?? "").toUpperCase()];
  const at = f.at_s;
  const left = c ? Math.max(0, c.to_s - at) : null;
  const aboardLeft = c?.aboard_whole_s !== undefined && c.aboard_s !== undefined ? Math.max(0, c.aboard_whole_s - c.aboard_s) : null;
  const on = c?.stretches.find((x) => at >= x.from_s && at < x.to_s);
  const after = c?.stretches.find((x) => x.from_s > at);
  const doing = c?.times_light ? "Faster than light" : on ? { push: "Speeding up", coast: "Coasting", brake: "Slowing down" }[on.kind] : s.means === "jump" || (c && c.gone_m === undefined) ? "In the jump" : "Between the stars";
  const togo = c?.gone_m !== undefined ? Math.max(0, c.whole_m - c.gone_m) : null;
  const g0 = constant("g0");
  const most = Math.max(0, ...(c?.stretches ?? []).map((x) => x.push_m_s2));
  const beta = c?.of_light;
  // The crew's own clock is the one they live by: it stands first where the two differ.
  const apart = aboardLeft !== null && left !== null && aboardLeft < 0.995 * left;
  const rate = c?.aboard_rate;
  return {
    phase: "stars",
    craft,
    doing,
    clock: left === null ? "" : `ARRIVES IN ${years(apart ? aboardLeft! : left)}${apart ? " ABOARD" : ""}`,
    about: left !== null && apart ? `${years(left)} AT HOME` : to,
    left: c?.times_light
      ? { title: "SPEED", value: c.times_light, says: `${sayNumber(c.times_light, 3)} × LIGHT`, decades: 1, least: 0.1, short, marks: [{ v: 1, says: "LIGHT" }], under: [] }
      : beta !== undefined
        ? { title: "SPEED", value: Math.max(1e-4, beta * 100), says: ofLight(beta), decades: 0.9, least: 1e-3, most: 100, short, marks: [{ v: 100, says: "LIGHT", red: true }], under: [...(rate !== undefined && rate < 0.995 ? [{ says: `1 DAY HERE IS ${sayNumber(1 / rate, 2, { decimals: 2 })} AT HOME` }] : []), ...(on ? [{ says: on.push_m_s2 > 0 ? `PUSH ${sayNumber(on.push_m_s2 / g0, 3, { decimals: 2 })} g` : "NO PUSH", dim: true }] : [])] }
        : null,
    right: togo !== null ? { title: "DISTANCE", value: Math.max(1, togo), says: lightYears(togo), decades: 0.75, least: 1000, unit: togo > 0.1 * LIGHT_YEAR_M ? LIGHT_YEAR_M : togo > 0.05 * AU ? AU : 1000, short, marks: [], under: [...(to ? [{ says: `TO ${to}` }] : []), ...(s.word_back_s !== undefined && from ? [{ says: `WORD HOME TAKES ${years(s.word_back_s)}`, dim: true }] : [])] } : null,
    bars: [
      ...(s.fuel && s.fuel.at_start_t > 0 ? [{ id: "fuel", says: "FUEL", v: s.fuel.left_t / s.fuel.at_start_t, bad: s.fuel.left_t / s.fuel.at_start_t < 0.02 && !!after }] : []),
      ...(most > 0 && on ? [{ id: "g", says: "FELT", v: on.push_m_s2 / most, text: `${sayNumber(on.push_m_s2 / g0, 3, { decimals: 2 })} g` }] : []),
    ],
    next: after ? { says: `${after.kind === "brake" ? "TURN OVER" : after.kind === "coast" ? "ENGINES OFF" : "ENGINES ON"} IN`, in_s: after.from_s - at, in: years(c?.aboard_s !== undefined ? after.aboard_s - c.aboard_s : after.from_s - at) } : null,
    alarms: [],
    notes: f.notes,
  };
}

/** Diamonds at round distances from the star ahead, nearest the craft first: light years, then AU as it comes in. */
export function starGates(togo_m: number, whole_m: number, most = 9): { left_m: number; says: string }[] {
  const out: { left_m: number; says: string }[] = [];
  const unit = (m: number) => (m >= 0.099 * LIGHT_YEAR_M ? LIGHT_YEAR_M : AU);
  let e = Math.floor(Math.log10(Math.min(togo_m, whole_m) / unit(togo_m)));
  let per = unit(togo_m);
  for (let guard = 0; guard < 24 && out.length < most; guard++, e--) {
    for (const k of [7, 5, 4, 3, 2, 1.5, 1]) {
      const m = k * 10 ** e * per;
      if (m >= togo_m * 0.999 || out.length >= most) continue;
      if (per === LIGHT_YEAR_M && m < 0.099 * LIGHT_YEAR_M) {
        per = AU;
        e = 5;
        break;
      }
      const v = sig(k * 10 ** e, 2);
      out.push({ left_m: m, says: `${v >= 1000 ? short(v) : v} ${per === AU ? "AU" : "LY"}` });
    }
  }
  return out;
}

// ── The way between worlds, drawn ───────────────────────────────────────────────────────────────────────────────────

export interface CruiseWay {
  /** The path flown and the path ahead, in metres from the star. */
  points: TrackPoint[];
  ship: V3;
  end: V3;
  /** Whether it goes all the way: a chart without the world it is bound for can hold the first of it alone. */
  whole: boolean;
}
/** One line of points through all a voyage's runs, in order; none once the ship is past the last of it that is known. */
export function wayOf(track: Track | undefined, at_s: number): CruiseWay | null {
  const points = (track?.runs ?? []).filter((r) => r.points.length > 1).flatMap((r) => r.points).sort((a, b) => a.t_s - b.t_s);
  if (points.length < 2) return null;
  const last = points[points.length - 1]!;
  const whole = last.t_s >= track!.to_s - 60;
  if (!whole && at_s > last.t_s) return null;
  return { points, ship: placeOn(points, at_s), end: last.r_m, whole };
}
export function placeOn(ps: readonly TrackPoint[], t: number): V3 {
  const i = ps.findIndex((p) => p.t_s >= t);
  if (i < 0) return ps[ps.length - 1]!.r_m;
  if (i === 0) return ps[0]!.r_m;
  const [a, b] = [ps[i - 1]!, ps[i]!];
  return plus(a.r_m, less(b.r_m, a.r_m), b.t_s > a.t_s ? (t - a.t_s) / (b.t_s - a.t_s) : 1);
}
/** An eye over and behind the craft, looking across all of the way still to go, which grows as it closes in. `held` is the least it frames, metres. */
export function cruiseLens(way: CruiseWay, aspect: number, held: number): Lens {
  const ahead = [way.ship, ...way.points.filter((p) => p.t_s > nowOf(way)).map((p) => p.r_m), way.end];
  const to = less(way.end, way.ship);
  const flat = Math.hypot(to[0], to[1]) > 1 ? norm([to[0], to[1], 0]) : ([1, 0, 0] as V3);
  const across = norm(cross(flat, [0, 0, 1]));
  // The middle and the size of what is ahead, both ways across the plane.
  const span = (d: V3) => {
    const v = ahead.map((p) => p[0] * d[0] + p[1] * d[1]);
    return [Math.min(...v), Math.max(...v)] as const;
  };
  const [a0, a1] = span(flat);
  const [b0, b1] = span(across);
  const mid: V3 = [flat[0] * ((a0 + a1) / 2) + across[0] * ((b0 + b1) / 2), flat[1] * ((a0 + a1) / 2) + across[1] * ((b0 + b1) / 2), (way.ship[2] + way.end[2]) / 2];
  const size = Math.max(held, (a1 - a0) * 1.0, ((b1 - b0) * 1.5) / Math.min(1.8, aspect));
  const tilt = (34 * Math.PI) / 180;
  const back = 1.42 * size;
  const eye = plus(plus(mid, flat, -back * Math.cos(tilt)), [0, 0, 1], back * Math.sin(tilt));
  const fwd = norm(less(mid, eye));
  return { eye, fwd, up: norm(cross(cross(fwd, [0, 0, 1]), fwd)), fov_deg: 50 };
}
const nowOf = (w: CruiseWay) => {
  // The craft's own second: the first point after which it lies.
  let best = 0;
  let d = Infinity;
  w.points.forEach((p, i) => {
    const m = Math.hypot(...less(p.r_m, w.ship));
    if (m < d) (d = m), (best = i);
  });
  return w.points[best]!.t_s;
};
/** Diamonds standing on the way ahead at even steps of what is left by equal ratios, square to it. */
export function cruiseGates(way: CruiseWay, at_s: number, most = 8): { corners: V3[]; near: number; t_s: number }[] {
  const ps = [{ t_s: at_s, r_m: way.ship }, ...way.points.filter((p) => p.t_s > at_s)];
  const left = new Array<number>(ps.length).fill(0);
  for (let i = ps.length - 2; i >= 0; i--) left[i] = left[i + 1]! + Math.hypot(...less(ps[i + 1]!.r_m, ps[i]!.r_m));
  const now = left[0]!;
  if (!(now > 0)) return [];
  const out: { corners: V3[]; near: number; t_s: number }[] = [];
  const A = 6;
  for (let n = Math.floor(Math.log10(now) * A - 1e-6); out.length < most; n--) {
    const m = 10 ** (n / A);
    if (m < 0.03 * now) break;
    const i = left.findIndex((l) => l <= m);
    if (i <= 0) continue;
    const k = (left[i - 1]! - m) / Math.max(1e-9, left[i - 1]! - left[i]!);
    const p = plus(ps[i - 1]!.r_m, less(ps[i]!.r_m, ps[i - 1]!.r_m), k);
    const along = norm(less(ps[i]!.r_m, ps[i - 1]!.r_m));
    const right = norm(cross(along, [0, 0, 1]));
    const top = cross(right, along);
    const half = 0.055 * m + 0.004 * now;
    out.push({ corners: [plus(p, right, half), plus(p, top, half), plus(p, right, -half), plus(p, top, -half)], near: m / now, t_s: ps[i - 1]!.t_s + (ps[i]!.t_s - ps[i - 1]!.t_s) * k });
  }
  return out;
}
