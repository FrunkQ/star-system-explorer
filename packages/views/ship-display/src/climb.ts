// The ship's display on the way up (RG2), from the kernel's own climb (`plan_ascent`): how high and how fast against the
// orbit it is making for, what drops off next, and the path ahead as diamonds. Pure.
import type { AscentPlan, AscentSample } from "../../../ui-contract/src/index.ts";
import { say, sayNumber } from "../../../ui-contract/src/index.ts";
import { ascentAt, placeOver } from "../../../renderer/src/index.ts";
import { short, ticking, type Bar, type DisplayAlarm, type DisplayFrame, type TapeMark } from "./frame.ts";
import { cross, less, norm, plus, type Lens, type V3 } from "./tube.ts";

const metres = (m: number) => say(m, "length", undefined, { sig: m < 100 ? 2 : 3 }).text;
const speed = (v: number) => say(v, "speed", undefined, { sig: Math.abs(v) < 100 ? 2 : 3 }).text;

/** What stays the same all the way up: worked out once for a climb. */
export interface Climb {
  plan: AscentPlan;
  /** How high the orbit it makes for is, and the speed that holds there, as the stars see it. */
  target_m: number;
  orbit_speed_m_s: number;
  /** When it is in orbit; null for a climb that never gets there. */
  orbit_s: number | null;
  /** Each stage as it lights: when, what it weighs then with all above it, and its propellant. */
  stages: { from_s: number; to_s: number; mass_kg: number; propellant_kg: number; name: string }[];
  /** The steps ahead worth a countdown, in order. */
  steps: { t_s: number; says: string }[];
}

const STEPS: Record<string, string> = { ignition: "ENGINES", release: "LIFT-OFF", "max-q": "MOST AIR PUSH", staging: "STAGE", lit: "NEXT ENGINES", shed: "COVER OFF", drift: "ENGINES OFF", orbit: "ORBIT" };

export function climbOf(plan: AscentPlan): Climb {
  const { telemetry: tel, events, outcome, dropped } = plan.ascent;
  const orbit = events.find((e) => e.kind === "orbit")?.t_s ?? null;
  const target = Number(outcome["target_m"]);
  const flown = plan.rocket.stages;
  const lit = flown.map((s, i) => {
    const mine = tel.filter((x) => x.stage === i);
    // A strap-on burns beside the next stage: its time is until it is let go.
    const away = dropped.find((d) => d.stage === i)?.t_s;
    const first = mine[0]?.t_s ?? tel[0]!.t_s;
    return { from_s: first, to_s: away ?? mine[mine.length - 1]?.t_s ?? first, mass_kg: mine[0]?.mass_kg ?? 0, propellant_kg: s.propellant_kg, name: s.name };
  });
  return {
    plan,
    target_m: target > 0 ? target : outcome.highest_m,
    orbit_speed_m_s: outcome.orbit_speed_m_s,
    orbit_s: orbit,
    stages: lit,
    steps: events.flatMap((e) => (STEPS[e.kind] ? [{ t_s: e.t_s, says: STEPS[e.kind]! }] : [])).sort((a, b) => a.t_s - b.t_s),
  };
}

/** What is wrong now, from this moment's figures alone, never from how the climb is known to end. */
export function climbAlarms(c: Climb, s: AscentSample): DisplayAlarm[] {
  const out: DisplayAlarm[] = [];
  const limit = c.plan.rocket.g_limit ?? 0;
  if (limit > 0) {
    const share = s.accel_g / limit;
    // An engine throttled to hold a limit sits on it: only past it is a danger.
    if (share > 1.02) out.push({ id: "g", level: "danger", says: "TOO MANY G", why: `Push at ${Math.round(share * 100)}% of its limit` });
    else if (share > 0.9) out.push({ id: "g", level: "watch", says: "HIGH G", why: `Push at ${Math.round(share * 100)}% of its limit` });
  }
  if (s.t_s > 0 && s.altitude_m > 1 && s.vertical_m_s < -30 && s.orbit_speed_m_s < 0.9 * c.orbit_speed_m_s) out.push({ id: "falling", level: "danger", says: "FALLING BACK", why: `Sinking at ${speed(-s.vertical_m_s)}, short of the speed that holds an orbit` });
  return out;
}

export function climbFrame(c: Climb, craft: string, t_s: number, world = ""): DisplayFrame {
  const s = ascentAt(c.plan.ascent.telemetry, t_s);
  const held = t_s < 0;
  const up = c.orbit_s !== null && t_s >= c.orbit_s;
  // Both speeds as the stars see them: standing on the pad it already has the world's own turn.
  const needed = Math.max(0, c.orbit_speed_m_s - s.orbit_speed_m_s);
  const staging = c.plan.ascent.events.find((e) => e.kind === "staging" && e.t_s > t_s);
  const maxq = c.plan.ascent.events.find((e) => e.kind === "max-q");
  const heightOf = (t: number) => ascentAt(c.plan.ascent.telemetry, t).altitude_m;
  const marks: TapeMark[] = [
    ...(maxq && maxq.t_s > t_s ? [{ v: heightOf(maxq.t_s), says: "MOST AIR PUSH" }] : []),
    ...(staging ? [{ v: heightOf(staging.t_s), says: "STAGE" }] : []),
    { v: c.target_m, says: "ORBIT", red: true },
  ];
  const stage = c.stages[s.stage];
  // What is left in the stage now burning, from what the whole rocket has lost since it lit.
  const left = stage && stage.propellant_kg > 0 ? Math.min(1, Math.max(0, 1 - (stage.mass_kg - s.mass_kg) / stage.propellant_kg)) : null;
  const q = c.plan.ascent.outcome.max_q_pa;
  const limit = c.plan.rocket.g_limit ?? 0;
  const bars: Bar[] = [
    { id: "thrust", says: "THRUST", v: s.engines > 0 ? s.thrust : 0 },
    ...(left === null || !s.engines ? [] : [{ id: "stage", says: `STAGE ${s.stage + 1}`, v: left, text: `${Math.round(left * 100)}% EST` }]),
    ...(q > 0 ? [{ id: "air", says: "AIR PUSH", v: s.q_pa / q }] : []),
    { id: "g", says: "FELT", v: limit > 0 ? s.accel_g / limit : s.accel_g / Math.max(1, c.plan.ascent.outcome.peak_g), text: `${sayNumber(s.accel_g, 3, { decimals: 1 })} g`, bad: limit > 0 && s.accel_g > 1.02 * limit },
  ];
  const next = c.steps.find((x) => x.t_s > t_s + 0.05);
  return {
    phase: held ? "pad" : up ? "orbit" : "climb",
    craft,
    doing: held ? "On the pad" : up ? "In orbit" : s.engines > 0 ? `Climbing, stage ${s.stage + 1} of ${c.plan.rocket.stages.length}` : "Between stages",
    clock: held ? `LIFT-OFF IN ${ticking(-t_s)}` : up ? "ORBIT MADE" : c.orbit_s !== null ? `ORBIT IN ${ticking(c.orbit_s - t_s)}` : `T+${ticking(t_s)}`,
    about: held ? `ORBIT AT ${metres(c.target_m)}` : `T+${ticking(t_s)}`,
    left: {
      title: world ? `SPEED ROUND ${world.toUpperCase()}` : "SPEED", value: Math.max(1, s.orbit_speed_m_s), says: speed(s.orbit_speed_m_s), decades: 0.5, least: 10, short,
      marks: [{ v: c.orbit_speed_m_s, says: "ORBIT SPEED", red: true }],
      under: [{ says: up ? "HOLDS ITS ORBIT" : `STILL NEEDS ${speed(needed)}` }, { says: `${s.vertical_m_s < 0 ? "SINKING" : "RISING"} ${speed(Math.abs(s.vertical_m_s))}`, dim: true }],
    },
    right: { title: "HEIGHT", value: Math.max(1, s.altitude_m), says: metres(s.altitude_m), decades: 0.75, least: 10, short, marks, under: [{ says: `${metres(s.downrange_km * 1000)} FROM THE PAD`, dim: true }] },
    bars,
    next: next && !up && next.says !== "ORBIT" && !(held && next.says === "LIFT-OFF") ? { says: `${next.says} IN`, in_s: next.t_s - t_s, in: ticking(next.t_s - t_s) } : null,
    alarms: climbAlarms(c, s),
    notes: left === null ? [] : ["The stage's fuel is an estimate, from what the whole rocket has lost since that stage lit."],
  };
}

// ── The way up, seen from aboard ────────────────────────────────────────────────────────────────────────────────────

/** Where it is at a second of the climb, in the pad's own frame. */
export const climbPlace = (c: Climb, t_s: number): { at: V3; up: V3; on: V3 } => {
  const s = ascentAt(c.plan.ascent.telemetry, t_s);
  return placeOver(s.altitude_m, s.downrange_km, c.plan.heading_deg, 0, c.plan.radius_m);
};
/** How far below the middle of the screen the path ahead is kept, and how far under level it ever looks, degrees. */
const RAD = Math.PI / 180;
/**
 * The screen's own eye when it flies up: behind the craft's nose, looking where it is going, so the path comes at it. It
 * looks along the way it will have gone a little later, which leads into each turn. `stands_m`: how high its eye is over
 * the pad's ground as it stands there, where a real ground is drawn round it.
 */
export function climbLens(c: Climb, t_s: number, stands_m = 0): Lens {
  const now = climbPlace(c, t_s);
  const end = c.plan.ascent.telemetry[c.plan.ascent.telemetry.length - 1]!.t_s;
  const lead = Math.min(end, Math.max(0.5, t_s) * 1.35 + 6);
  const to = less(climbPlace(c, lead).at, now.at);
  const straight = Math.hypot(...to) > 1 ? norm(to) : now.up;
  // Straight up has no "up" across it: the way it will go over the ground stands in, which is also where the turn is.
  const rise = straight[0] * now.up[0] + straight[1] * now.up[1] + straight[2] * now.up[2];
  // Turned down a little so that the world's edge stays in the foot of the picture once it leans over.
  const down = Math.min(1, Math.max(0, (Math.acos(Math.min(1, Math.max(-1, rise))) / RAD - 55) / 30)) * 7 * RAD;
  const over = norm(plus(now.up, straight, -rise));
  const up = Math.abs(rise) > 0.9995 ? ([-now.on[0], -now.on[1], -now.on[2]] as V3) : over;
  const fwd = norm(plus([straight[0] * Math.cos(down), straight[1] * Math.cos(down), straight[2] * Math.cos(down)], up, -Math.sin(down)));
  return { eye: plus(now.at, [0, 0, 1], stands_m), fwd, up: norm(cross(cross(fwd, up), fwd)), fov_deg: 62 };
}

export interface ClimbGate {
  corners: [V3, V3, V3, V3];
  /** 1 nearest to 0 farthest. */
  near: number;
  t_s: number;
}
/** Diamonds square to the path ahead, at even steps of the time still to go by equal ratios: near ones pass, far ones wait. */
export function climbGates(c: Climb, t_s: number, least_m: number, most = 8): ClimbGate[] {
  const end = c.orbit_s ?? c.plan.ascent.telemetry[c.plan.ascent.telemetry.length - 1]!.t_s;
  const now = climbPlace(c, t_s).at;
  const out: ClimbGate[] = [];
  // Heights at round steps, each half as high again, so that a gate stands still in the sky while it is flown through.
  const h0 = Math.max(60, climbHeight(c, Math.max(0, t_s)));
  for (let n = Math.ceil(Math.log(h0 * 1.02) / Math.log(1.32)); out.length < most; n++) {
    const h = Math.pow(1.32, n);
    if (h > c.target_m * 0.995) break;
    const t = whenAt(c, h, Math.max(0, t_s), end);
    if (t === null) break;
    out.push(gateAt(c, t, now, least_m, 0));
  }
  // Near orbit it no longer climbs, it only goes faster: the rest stand along the level way there.
  const last = out[out.length - 1]?.t_s ?? Math.max(0, t_s);
  const step = [5, 10, 20, 30, 60, 120, 300].find((s) => (end - last) / s <= Math.max(1, most - out.length)) ?? 600;
  for (let t = (Math.floor(last / step) + 1) * step; out.length < most && t < end - 0.4 * step; t += step) out.push(gateAt(c, t, now, least_m, 0));
  if (end > t_s + 1 && c.orbit_s !== null) out.push(gateAt(c, end, now, least_m, 1));
  const far = Math.max(...out.map((g) => g.near), 1e-9);
  return out.map((g) => ({ ...g, near: 1 - g.near / far })).sort((a, b) => a.t_s - b.t_s);
}
const climbHeight = (c: Climb, t: number) => ascentAt(c.plan.ascent.telemetry, t).altitude_m;
function whenAt(c: Climb, h: number, from: number, to: number): number | null {
  const tel = c.plan.ascent.telemetry;
  const i = tel.findIndex((x) => x.t_s > from && x.t_s <= to && x.altitude_m >= h);
  if (i <= 0) return null;
  let [lo, hi] = [Math.max(from, tel[i - 1]!.t_s), tel[i]!.t_s];
  for (let k = 0; k < 24; k++) {
    const m = (lo + hi) / 2;
    if (climbHeight(c, m) >= h) hi = m;
    else lo = m;
  }
  return hi;
}
/** `near` here is its distance; `gates` turns that into a share. */
function gateAt(c: Climb, t: number, eye: V3, least_m: number, wide: number): ClimbGate {
  const p = climbPlace(c, t);
  const [a, b] = [climbPlace(c, Math.max(0, t - 0.5)).at, climbPlace(c, t + 0.5).at];
  const way = less(b, a);
  const along = Math.hypot(...way) > 0.01 ? norm(way) : p.up;
  const right = Math.abs(along[0] * p.up[0] + along[1] * p.up[1] + along[2] * p.up[2]) > 0.9995 ? norm(cross(p.on, p.up)) : norm(cross(along, p.up));
  const top = cross(right, along);
  const d = Math.hypot(...less(p.at, eye));
  const half = Math.max(least_m, (0.05 + 0.02 * wide) * climbHeight(c, t) + 0.045 * d);
  return { corners: [plus(p.at, right, half), plus(p.at, top, half), plus(p.at, right, -half), plus(p.at, top, -half)], near: d, t_s: t };
}

/** Whether the world stands between an eye and a point of the way ahead. */
export function behindWorld(c: Climb, eye: V3, p: V3): boolean {
  const R = c.plan.radius_m;
  const [a, d] = [plus(eye, [0, 0, R]), less(p, eye)];
  const dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const t = -(a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / Math.max(1e-9, dd);
  return t > 0 && t < 1 && Math.hypot(...plus(a, d, t)) < R;
}

/** The world under it with no picture behind: its edge against the dark, and rings on the ground round the pad. */
export function climbWorld(c: Climb, eye: V3): { edge: V3[]; rings: V3[][]} {
  const R = c.plan.radius_m;
  const mid: V3 = [0, 0, -R];
  const from = less(eye, mid);
  const d = Math.max(R + 2, Math.hypot(...from));
  const out = norm(from);
  const side = norm(cross(out, Math.abs(out[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const on = cross(side, out);
  // The circle where a line from the eye just touches the ground.
  const [h, r] = [(R * R) / d, R * Math.sqrt(Math.max(0, 1 - (R / d) ** 2))];
  const around = (a: number): V3 => [0, 1, 2].map((k) => mid[k]! + out[k]! * h + (side[k]! * Math.cos(a) + on[k]! * Math.sin(a)) * r) as V3;
  const edge = Array.from({ length: 181 }, (_, i) => around((i * Math.PI) / 90));
  const seen = (p: V3) => (p[0] - mid[0]) * out[0] + (p[1] - mid[1]) * out[1] + (p[2] - mid[2]) * out[2] >= h * 0.9999;
  const rings: V3[][] = [];
  const line = (n: number, at: (i: number) => V3) => {
    let run: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const p = at(i);
      if (seen(p)) run.push(p);
      else {
        if (run.length > 1) rings.push(run);
        run = [];
      }
    }
    if (run.length > 1) rings.push(run);
  };
  for (const km of [1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 400, 600, 800, 1000, 1300, 1600, 2000, 2500, 3000, 4000, 5000]) {
    if (km * 1000 > 1.2 * R) break;
    line(72, (i) => placeOver(0, km, (i * 5) % 360, 0, R).at);
  }
  for (let a = 0; a < 360; a += 15) line(40, (i) => placeOver(0, Math.min(1.2 * R, 5e6) / 1000 * (i / 40) ** 2.5, a, 0, R).at);
  return { edge, rings };
}
